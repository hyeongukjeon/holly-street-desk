// Builds the "Seongsu sample district" from OpenStreetMap streets:
//   30 street blocks (polygons made by closing the street network), ~150 street assets,
//   ~400 simulated citizen reports over 6 months with a few patterns planted on purpose.
// Output: app/src/data/district.json (bundled into the Forge app for "Load sample district").
// Street geometry © OpenStreetMap contributors, ODbL 1.0.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import * as turf from '@turf/turf';

const osm = readFileSync(new URL('../data/osm-seongsu.osm', import.meta.url), 'utf8');

// ---------- parse OSM XML (nodes + highway ways) ----------
const nodes = new Map();
for (const m of osm.matchAll(/<node id="(\d+)"[^>]*?lat="([-\d.]+)" lon="([-\d.]+)"/g)) nodes.set(m[1], [+m[3], +m[2]]);
const DRIVE = new Set(['primary', 'secondary', 'secondary_link', 'tertiary', 'residential', 'unclassified', 'living_street', 'service', 'pedestrian']);
const ways = [];
for (const m of osm.matchAll(/<way id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g)) {
  const tags = {};
  for (const t of m[2].matchAll(/<tag k="([^"]+)" v="([^"]*)"/g)) tags[t[1]] = t[2];
  if (!DRIVE.has(tags.highway) || tags.tunnel === 'yes' || (tags.layer && +tags.layer < 0)) continue;
  if (tags.highway === 'service' && tags.service) continue; // driveways, parking aisles
  const refs = [...m[2].matchAll(/<nd ref="(\d+)"/g)].map((r) => r[1]).filter((r) => nodes.has(r));
  if (refs.length > 1) ways.push({ id: m[1], name: tags['name:en'] || tags.name || null, nameKo: tags.name || null, refs });
}

// ---------- node the network: split ways wherever a node is shared ----------
const useCount = new Map();
for (const w of ways) for (const r of w.refs) useCount.set(r, (useCount.get(r) || 0) + 1);
const segs = [];
const seen = new Set();
for (const w of ways) {
  let start = 0;
  for (let i = 1; i < w.refs.length; i++) {
    if (i === w.refs.length - 1 || useCount.get(w.refs[i]) > 1) {
      const part = w.refs.slice(start, i + 1);
      const key = [part[0], part[part.length - 1], part.length].sort().join('|');
      if (!seen.has(key)) {
        seen.add(key);
        segs.push(turf.lineString(part.map((r) => nodes.get(r)), { name: w.name, nameKo: w.nameKo }));
      }
      start = i;
    }
  }
}
const streets = turf.featureCollection(segs);
const polys = turf.polygonize(streets).features;

// ---------- pick 30 blocks around Yeonmujang-gil ----------
const CENTER = turf.point([127.0556, 37.5437]);
const cand = polys
  .map((p) => ({ p, area: turf.area(p), c: turf.centroid(p) }))
  .filter((x) => x.area > 1500 && x.area < 45000)
  .map((x) => ({ ...x, d: turf.distance(x.c, CENTER) }))
  .sort((a, b) => a.d - b.d)
  .slice(0, 30);
if (cand.length < 30) throw new Error(`only ${cand.length} candidate blocks`);

// Label rows A..E by latitude (north = A), columns 1..n by longitude.
const lats = cand.map((x) => x.c.geometry.coordinates[1]).sort((a, b) => b - a);
const ROWS = 5;
const cut = (i) => lats[Math.floor((i * lats.length) / ROWS)];
for (const x of cand) {
  const lat = x.c.geometry.coordinates[1];
  let row = ROWS - 1;
  for (let i = 1; i < ROWS; i++) if (lat > cut(i)) { row = i - 1; break; }
  x.row = row;
}
const blocks = [];
for (let r = 0; r < ROWS; r++) {
  const inRow = cand.filter((x) => x.row === r).sort((a, b) => a.c.geometry.coordinates[0] - b.c.geometry.coordinates[0]);
  inRow.forEach((x, i) => {
    // nearest named street = the block's "address street"
    let best = null;
    for (const s of segs) {
      if (!s.properties.name) continue;
      const d = turf.pointToLineDistance(x.c, s);
      if (!best || d < best.d) best = { d, s };
    }
    const code = `${'ABCDE'[r]}-${i + 1}`;
    const ring = x.p.geometry.coordinates[0].map(([lon, lat]) => [+lon.toFixed(6), +lat.toFixed(6)]);
    blocks.push({
      code,
      street: best?.s.properties.name || 'Seongsu-dong',
      streetKo: best?.s.properties.nameKo || '성수동',
      areaM2: Math.round(x.area),
      centroid: x.c.geometry.coordinates.map((v) => +v.toFixed(6)),
      polygon: ring,
    });
  });
}

// ---------- deterministic RNG ----------
let seed = 20261213;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

// ---------- assets: ~5 per block ----------
const TYPES = {
  Bench: { prefix: 'BEN', per: [1, 2] },
  Streetlight: { prefix: 'LGT', per: [1, 2] },
  'Trash Bin': { prefix: 'BIN', per: [1, 2] },
  Tree: { prefix: 'TRE', per: [0, 1] },
  'Plaza Zone': { prefix: 'PLZ', per: [0, 0] },
};
const assets = [];
const plazaBlocks = new Set(['B-3', 'C-2', 'C-4', 'D-3']);
for (const b of blocks) {
  const ring = turf.lineString(b.polygon);
  const len = turf.length(ring);
  const centroid = turf.point(b.centroid);
  const place = (frac) => {
    const onEdge = turf.along(ring, len * frac);
    // pull 25% of the way toward the centroid so the asset sits on the sidewalk, inside the block
    const [x1, y1] = onEdge.geometry.coordinates;
    const [x2, y2] = centroid.geometry.coordinates;
    return [+(x1 + (x2 - x1) * 0.25).toFixed(6), +(y1 + (y2 - y1) * 0.25).toFixed(6)];
  };
  const plan = [];
  for (const [type, t] of Object.entries(TYPES)) {
    const n = type === 'Plaza Zone' ? (plazaBlocks.has(b.code) ? 1 : 0) : int(t.per[0], t.per[1]);
    for (let i = 0; i < n; i++) plan.push(type);
  }
  plan.forEach((type, i) => {
    const t = TYPES[type];
    const n = assets.filter((a) => a.block === b.code && a.type === type).length + 1;
    assets.push({
      key: `${t.prefix}-${b.code.replace('-', '')}-${String(n).padStart(2, '0')}`,
      type,
      block: b.code,
      lonlat: type === 'Plaza Zone' ? b.centroid : place((i + 0.5) / plan.length),
      installedYear: type === 'Tree' ? int(2005, 2020) : int(2012, 2024),
      shade: type === 'Plaza Zone' ? (b.code === 'C-4' ? 'none' : pick(['partial', 'full'])) : undefined,
    });
  });
}
// top up to exactly 150 with extra trash bins / benches on busy blocks
while (assets.length < 150) {
  const b = pick(blocks);
  const type = pick(['Trash Bin', 'Bench', 'Streetlight']);
  const t = TYPES[type];
  const n = assets.filter((a) => a.block === b.code && a.type === type).length + 1;
  const ring = turf.lineString(b.polygon);
  const p = turf.along(ring, turf.length(ring) * rnd()).geometry.coordinates;
  assets.push({ key: `${t.prefix}-${b.code.replace('-', '')}-${String(n).padStart(2, '0')}`, type, block: b.code,
    lonlat: [+(p[0] + (b.centroid[0] - p[0]) * 0.25).toFixed(6), +(p[1] + (b.centroid[1] - p[1]) * 0.25).toFixed(6)],
    installedYear: int(2012, 2024) });
}
assets.length = 150;

// ---------- simulated reports, 2026-06-13 .. 2026-12-12 ----------
const START = Date.UTC(2026, 5, 13);
const END = Date.UTC(2026, 11, 12, 23, 0);
const DAY = 86400000;
const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
const assetsOf = (code, type) => assets.filter((a) => a.block === code && (!type || a.type === type));

const CATEGORY_ASSET = { Damage: ['Bench', 'Trash Bin', 'Streetlight'], Graffiti: [null], Litter: ['Trash Bin', null], Lighting: ['Streetlight'], 'Seating & Shade': ['Plaza Zone', 'Bench'], Other: [null] };
const TEXT = {
  Damage: ['Bench slat is cracked', 'Bin lid broken off', 'Lamp post base is dented', 'Loose bolts on the bench', 'Bin is tipped over and bent'],
  Graffiti: ['Spray paint tags on the shutter wall', 'Graffiti on the utility box', 'New tags on the side of the building', 'Marker graffiti on the bench'],
  Litter: ['Trash piled next to the bin', 'Overflowing bin, bags on the sidewalk', 'Cups and food waste in the alley', 'Cigarette butts and bottles everywhere'],
  Lighting: ['Streetlight is out', 'Lamp flickers all night', 'Light out at the corner, very dark'],
  'Seating & Shade': ['No shade at the plaza in the afternoon', 'Need more seating, people sit on the curb', 'Too hot to sit here after 2pm'],
  Other: ['Felt unsafe walking here at night', 'Broken paving stone, tripping hazard', 'Sign is missing'],
};
const reports = [];
let seq = 1;
function report(cat, code, t, extra = {}) {
  const want = pick(CATEGORY_ASSET[cat]);
  const pool = want ? assetsOf(code, want) : [];
  const asset = pool.length ? pick(pool) : null;
  const b = blocks.find((x) => x.code === code);
  const base = asset ? asset.lonlat : b.centroid;
  const jitter = () => (rnd() - 0.5) * 0.0003;
  const r = {
    id: `SIM-${String(seq++).padStart(4, '0')}`,
    category: cat,
    block: code,
    asset: asset?.key || null,
    lonlat: [+(base[0] + jitter()).toFixed(6), +(base[1] + jitter()).toFixed(6)],
    reportedAt: iso(t),
    summary: pick(TEXT[cat]),
    channel: pick(['portal', 'portal', 'email', 'crew']),
    ...extra,
  };
  reports.push(r);
  return r;
}
const resolveAfter = (r, days) => { r.resolvedAt = iso(Date.parse(r.reportedAt) + days * DAY); return r; };
const randTime = (from = START, to = END) => {
  const t = from + rnd() * (to - from);
  const d = new Date(t); d.setUTCHours(int(0, 13), int(0, 59)); // 09:00-22:59 KST
  return Math.min(d.getTime(), END);
};

// Planted pattern 1: disorder contagion. Graffiti left > 5 days in these blocks -> more litter in the next 14 days.
const CONTAGION = ['B-2', 'C-3', 'D-4', 'E-2'];
// Control: graffiti cleaned within 2 days -> litter stays at baseline.
const QUICK_CLEAN = ['A-2', 'B-4', 'C-1', 'D-2', 'E-4'];
// Planted pattern 2: care signal. Block-wide cleanup + planting done on these dates -> fewer reports after.
const CARE = { 'A-3': Date.UTC(2026, 8, 10), 'C-5': Date.UTC(2026, 8, 24), 'D-1': Date.UTC(2026, 9, 8) };
// Planted pattern 3: repeat-failure benches.
const REPEAT_BENCHES = [assetsOf('C-2', 'Bench')[0], assetsOf('E-3', 'Bench')[0]].filter(Boolean);
// Planted pattern 5: lighting outages -> night safety reports.
const DARK = { 'B-1': Date.UTC(2026, 9, 20), 'D-5': Date.UTC(2026, 10, 5) };

// Background noise: ~170 reports spread over every block
const BG = ['Damage', 'Litter', 'Litter', 'Graffiti', 'Lighting', 'Other', 'Seating & Shade'];
for (let i = 0; i < 170; i++) {
  const b = pick(blocks).code;
  if (CARE[b] && rnd() < 0.5) continue;
  const r = report(pick(BG), b, randTime());
  if (Date.parse(r.reportedAt) < END - 10 * DAY || rnd() < 0.5) resolveAfter(r, int(1, 6));
}
// Graffiti episodes
const episodes = [];
for (const code of [...CONTAGION, ...QUICK_CLEAN]) {
  const slow = CONTAGION.includes(code);
  for (let k = 0; k < 3; k++) {
    const t = randTime(START + k * 55 * DAY, START + (k + 1) * 55 * DAY - 20 * DAY);
    const g = resolveAfter(report('Graffiti', code, t), slow ? int(6, 12) : int(1, 2));
    episodes.push({ block: code, reportId: g.id, slow });
    const litter = slow ? int(4, 6) : int(0, 1);
    for (let j = 0; j < litter; j++) resolveAfter(report('Litter', code, t + int(1, 14) * DAY + int(0, 8) * 3600000), int(1, 4));
  }
}
// Care-signal blocks: busy before the intervention, quiet after
const interventions = [];
for (const [code, when] of Object.entries(CARE)) {
  interventions.push({ block: code, kind: 'Cleanup + planting', completedAt: iso(when) });
  for (let i = 0; i < 14; i++) resolveAfter(report(pick(['Litter', 'Graffiti', 'Damage', 'Litter']), code, randTime(START, when - DAY)), int(1, 5));
  for (let i = 0; i < 3; i++) resolveAfter(report(pick(['Litter', 'Damage', 'Other']), code, randTime(when + 3 * DAY, END - 5 * DAY)), int(1, 4));
}
// Repeat-failure benches: 4 damage reports within ~80 days
for (const bench of REPEAT_BENCHES) {
  const t0 = randTime(Date.UTC(2026, 8, 1), Date.UTC(2026, 8, 15));
  for (let k = 0; k < 4; k++) {
    const r = report('Damage', bench.block, t0 + k * int(18, 24) * DAY);
    r.asset = bench.key; r.lonlat = bench.lonlat; r.summary = pick(['Bench slat is cracked again', 'Bench leg wobbling, bolts loose', 'Bench seat broken']);
    resolveAfter(r, int(2, 5));
  }
}
// Lighting outages followed by night-time safety reports
for (const [code, when] of Object.entries(DARK)) {
  const lamp = assetsOf(code, 'Streetlight')[0];
  const l = report('Lighting', code, when); if (lamp) l.asset = lamp.key; resolveAfter(l, 9);
  for (let i = 0; i < 4; i++) {
    const t = when + int(1, 9) * DAY; const d = new Date(t); d.setUTCHours(13, int(0, 50)); // ~22:00 KST
    const r = report('Other', code, d.getTime()); r.summary = 'Felt unsafe walking here at night, it is very dark'; resolveAfter(r, 3);
  }
}
// Shade: C-4 has a plaza with no shade
for (let i = 0; i < 6; i++) {
  const t = randTime(Date.UTC(2026, 5, 20), Date.UTC(2026, 8, 10)); const d = new Date(t); d.setUTCHours(int(5, 7));
  report('Seating & Shade', 'C-4', d.getTime());
}
// Duplicates: same asset + category within 7 days
const dupBase = reports.filter((r) => r.asset && ['Damage', 'Lighting'].includes(r.category)).slice(0, 40);
for (let i = 0; i < 24; i++) {
  const o = pick(dupBase);
  const r = report(o.category, o.block, Math.min(Date.parse(o.reportedAt) + int(2, 60) * 3600000, END));
  r.asset = o.asset; r.lonlat = o.lonlat; r.duplicateOf = o.id; if (o.resolvedAt) r.resolvedAt = o.resolvedAt;
}
// Top up to 400 with background
while (reports.length < 400) {
  const r = report(pick(BG), pick(blocks).code, randTime());
  if (Date.parse(r.reportedAt) < END - 10 * DAY) resolveAfter(r, int(1, 6));
}
reports.sort((a, b) => a.reportedAt.localeCompare(b.reportedAt));
reports.forEach((r, i) => (r.id = `SIM-${String(i + 1).padStart(4, '0')}`));
// re-point duplicateOf after renumbering is not needed for analysis; drop the stale ids
for (const r of reports) if (r.duplicateOf) r.duplicateOf = true;

const out = {
  name: 'Seongsu sample district',
  attribution: 'Street geometry © OpenStreetMap contributors (ODbL 1.0). Reports are simulated.',
  generatedAt: iso(Date.now()),
  period: { from: iso(START), to: iso(END) },
  blocks,
  assets,
  reports,
  interventions,
  planted: { contagion: CONTAGION, quickClean: QUICK_CLEAN, care: Object.keys(CARE), repeatBenches: REPEAT_BENCHES.map((b) => b.key), dark: Object.keys(DARK), noShade: ['C-4'] },
};
mkdirSync(new URL('../app/src/data/', import.meta.url), { recursive: true });
writeFileSync(new URL('../app/src/data/district.json', import.meta.url), JSON.stringify(out));
const cats = {}; reports.forEach((r) => (cats[r.category] = (cats[r.category] || 0) + 1));
console.log(`blocks ${blocks.length}, assets ${assets.length}, reports ${reports.length}, open ${reports.filter((r) => !r.resolvedAt).length}`, cats);
console.log(blocks.map((b) => `${b.code}:${b.street}(${b.areaM2}m2)`).join('  '));
