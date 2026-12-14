// Intake triage: turn a free-text street report into a located, de-duplicated, routed work item.
// Pure functions (no Forge APIs) so they can be unit-tested and reused by scripts.
import { blockForPoint, nearestAsset, distanceM } from './geo.js';

export const CATEGORIES = ['Damage', 'Graffiti', 'Litter', 'Lighting', 'Seating & Shade', 'Other'];

const CATEGORY_ASSET_TYPES = {
  Damage: ['Bench', 'Trash Bin', 'Streetlight', 'Tree'],
  Lighting: ['Streetlight'],
  Litter: ['Trash Bin'],
  'Seating & Shade': ['Plaza Zone', 'Bench', 'Tree'],
};

const TYPE_WORDS = [
  ['Bench', /\b(bench|benches|seat)\b|벤치|의자/i],
  ['Streetlight', /\b(street ?light|lamp|light post|lamppost|light)\b|가로등|조명/i],
  ['Trash Bin', /\b(bin|trash ?can|garbage can|rubbish)\b|쓰레기통/i],
  ['Tree', /\b(tree|branch)\b|나무|가로수/i],
  ['Plaza Zone', /\b(plaza|square)\b|광장/i],
];

const CATEGORY_WORDS = [
  ['Graffiti', /graffiti|spray|tag(s|ged)?\b|낙서/i],
  ['Lighting', /light (is )?out|lamp.*(out|flicker)|dark|가로등|불이 꺼/i],
  ['Litter', /litter|trash|garbage|rubbish|overflow|쓰레기/i],
  ['Damage', /broken|crack|damag|bent|loose|wobbl|파손|부서/i],
  ['Seating & Shade', /shade|seating|too hot|그늘|앉을/i],
];

export const ASSET_KEY_RE = /\b(BEN|LGT|BIN|TRE|PLZ)-?([A-E])-?([1-9])-?(\d{2})\b/i;

/** Map a JSM request type name (or any text) onto one of our categories. */
export function categoryFrom(requestTypeName, text = '') {
  const hit = CATEGORIES.find((c) => requestTypeName && requestTypeName.toLowerCase().startsWith(c.toLowerCase().split(' ')[0]));
  if (hit) return hit;
  // A line that starts with the category name ("Litter. Block C-3.") is explicit: crews and email templates use it.
  const explicit = text.match(/^\s*(Damage|Graffiti|Litter|Lighting|Seating & Shade|Other)\b[.:]/im);
  if (explicit) return CATEGORIES.find((c) => c.toLowerCase() === explicit[1].toLowerCase());
  for (const [cat, re] of CATEGORY_WORDS) if (re.test(text)) return cat;
  return 'Other';
}

/** Find where the report is: asset sticker ID > coordinates/map link > block code > street name. */
export function locate(text, district) {
  const t = text || '';
  const key = t.match(ASSET_KEY_RE);
  if (key) {
    const norm = `${key[1]}-${key[2]}${key[3]}-${key[4]}`.toUpperCase();
    const asset = district.assets.find((a) => a.key === norm);
    if (asset) return { method: 'asset-id', point: asset.lonlat, asset, block: district.blocks.find((b) => b.code === asset.block) };
  }
  const coord = t.match(/(?:@|q=|ll=|^|[\s(])(3[3-8]\.\d{3,})\s*,\s*(12[4-9]\.\d{3,})/);
  if (coord) {
    const point = [+coord[2], +coord[1]];
    const block = blockForPoint(point, district.blocks);
    if (block) return { method: 'coordinates', point, block };
    return { method: 'coordinates-outside', point };
  }
  const code = t.match(/\bblock\s*([A-E])\s*-?\s*([1-9])\b/i) || t.match(/\b([A-E])-([1-9])\b/);
  if (code) {
    const block = district.blocks.find((b) => b.code === `${code[1].toUpperCase()}-${code[2]}`);
    if (block) return { method: 'block-code', point: block.centroid, block };
  }
  const lower = t.toLowerCase();
  const byStreet = district.blocks.filter((b) => (b.street && lower.includes(b.street.toLowerCase())) || (b.streetKo && t.includes(b.streetKo)));
  if (byStreet.length === 1) return { method: 'street', point: byStreet[0].centroid, block: byStreet[0] };
  if (byStreet.length > 1) return { method: 'street-ambiguous', candidates: byStreet.map((b) => b.code), street: byStreet[0].street };
  return { method: 'none' };
}

function assetTypeHint(text) {
  for (const [type, re] of TYPE_WORDS) if (re.test(text)) return type;
  return null;
}

/** Crew routing: lighting goes to the electrical crew, everything else by district row. */
export function crewFor(category, blockCode) {
  if (category === 'Lighting') return 'Electrical crew';
  if (!blockCode) return 'Dispatch';
  const row = blockCode[0];
  if (row === 'A' || row === 'B') return 'North crew';
  if (row === 'C') return 'Central crew';
  return 'South crew';
}

/**
 * @param report {summary, description, requestType, createdAt}
 * @param district {blocks, assets}
 * @param recent array of {key, category, block, asset, createdAt, resolvedAt?, duplicateOf?}
 */
export function triage(report, district, recent = [], { dupWindowDays = 7 } = {}) {
  const text = `${report.summary || ''}\n${report.description || ''}`;
  const category = categoryFrom(report.requestType, text);
  const loc = locate(text, district);
  let asset = loc.asset || null;
  const block = loc.block || null;
  const questions = [];

  // If we know the spot but not the item, snap to the nearest asset of a plausible type.
  if (!asset && loc.point && block) {
    const hint = assetTypeHint(text);
    const types = hint ? [hint] : CATEGORY_ASSET_TYPES[category];
    if (types) {
      const near = nearestAsset(loc.point, district.assets, { types, block: block.code, maxM: loc.method === 'coordinates' ? 40 : 1e9 });
      // only trust a block-level guess when the block has exactly one asset of that type
      const sameType = district.assets.filter((a) => a.block === block.code && types.includes(a.type));
      if (near && (loc.method === 'coordinates' || sameType.length === 1)) asset = near.asset;
    }
  }

  if (loc.method === 'none') questions.push('Where is this? Reply with the ID on the sticker (like BEN-C2-01), a map link, or the nearest street and building.');
  if (loc.method === 'street-ambiguous') questions.push(`Which part of ${loc.street} is it? A nearby shop name or a map link helps.`);
  if (loc.method === 'coordinates-outside') questions.push('That location is outside the area this team looks after. Is the map pin right?');
  if (!asset && CATEGORY_ASSET_TYPES[category] && ['Damage', 'Lighting'].includes(category) && block)
    questions.push('Which item is it? The ID sticker on the bench, light or bin (like LGT-C3-01) lets us send the right part.');

  // Duplicates: same asset + same category within the window (strict); same block + category = related only.
  const now = Date.parse(report.createdAt || new Date().toISOString());
  const windowMs = dupWindowDays * 86400000;
  const live = recent.filter((r) => r.key !== report.key && !r.duplicateOf && r.category === category && now - Date.parse(r.createdAt) <= windowMs && now >= Date.parse(r.createdAt) - 60000);
  const duplicateOf = asset ? live.find((r) => r.asset === asset.key && !r.resolvedAt) || null : null;
  const related = block ? live.filter((r) => r.block === block.code && r !== duplicateOf).map((r) => r.key).slice(0, 5) : [];

  return {
    category,
    locationMethod: loc.method,
    point: loc.point || null,
    block: block ? block.code : null,
    street: block ? block.street : null,
    asset: asset ? asset.key : null,
    assetType: asset ? asset.type : null,
    duplicateOf: duplicateOf ? duplicateOf.key : null,
    related,
    crew: crewFor(category, block?.code),
    questions,
  };
}

export { distanceM };
