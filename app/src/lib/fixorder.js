// F3 Fix-First Plan: rank open work by severity, spread risk (from Pattern Radar) and waiting time,
// then group it into one route per crew. Deterministic; every point of the score has a written reason.
import { crewFor } from './triage.js';
import { distanceM } from './geo.js';

const DAY = 86400000;
const SEVERITY = { Damage: 3, Lighting: 3, Graffiti: 2, Litter: 2, Other: 2, 'Seating & Shade': 1 };
const UNSAFE = /unsafe|dark|trip|hazard|danger|hurt|무섭|위험/i;

const verdictOf = (patterns, id) => patterns?.results?.find((r) => r.id === id) || null;

/**
 * @param open      open, non-duplicate reports: {id, key?, category, block, asset, reportedAt, summary, reporters?}
 * @param patterns  output of runPatterns
 * @param district  {blocks, assets}
 */
export function buildFixOrder(open, patterns, district, { asOf = Date.now(), limit = 25 } = {}) {
  const contagion = verdictOf(patterns, 'disorder-contagion');
  const light = verdictOf(patterns, 'light-safety');
  const repeat = verdictOf(patterns, 'repeat-failure');
  const repeatAssets = new Map((repeat?.assets || []).map((a) => [a.asset, a]));

  const items = open
    .filter((r) => r.block)
    .map((r) => {
      const days = Math.max(0, (asOf - Date.parse(r.reportedAt)) / DAY);
      const reasons = [];
      let score = SEVERITY[r.category] ?? 2;
      reasons.push(`${r.category} (severity ${score})`);
      if (UNSAFE.test(r.summary || '')) {
        score += 1;
        reasons.push('safety words in the report (+1)');
      }
      if (r.category === 'Graffiti' && days > 2 && contagion?.verdict === 'supported') {
        score += 3;
        reasons.push(`graffiti open ${Math.round(days)} days; here, slow cleanup was followed by ${contagion.effect.ratio}x more litter (+3)`);
      }
      if (r.category === 'Lighting' && light?.verdict === 'supported') {
        score += 2;
        reasons.push('outages here were followed by night safety reports (+2)');
      }
      const rep = r.asset && repeatAssets.get(r.asset);
      if (rep) {
        score += 2;
        reasons.push(`${r.asset} broke ${rep.damageIn90Days} times in 90 days: replace, don't patch (+2)`);
      }
      const wait = Math.min(days / 2, 3);
      if (wait >= 0.5) {
        score += wait;
        reasons.push(`waiting ${Math.round(days)} days (+${Math.round(wait * 10) / 10})`);
      }
      if ((r.reporters || 1) > 1) {
        score += 0.5 * (r.reporters - 1);
        reasons.push(`${r.reporters} people reported it (+${0.5 * (r.reporters - 1)})`);
      }
      return {
        id: r.id,
        key: r.key || null,
        category: r.category,
        block: r.block,
        asset: r.asset || null,
        summary: r.summary || '',
        crew: crewFor(r.category, r.block),
        daysOpen: Math.round(days * 10) / 10,
        score: Math.round(score * 10) / 10,
        action: rep ? 'Replace asset' : r.category === 'Graffiti' ? 'Remove graffiti' : r.category === 'Litter' ? 'Clear litter' : r.category === 'Lighting' ? 'Repair light' : 'Inspect and repair',
        reasons,
      };
    })
    .sort((a, b) => b.score - a.score || b.daysOpen - a.daysOpen)
    .slice(0, limit)
    .map((it, i) => ({ rank: i + 1, ...it }));

  // One route per crew: start at the crew's top item, then nearest next block.
  const centroid = Object.fromEntries(district.blocks.map((b) => [b.code, b.centroid]));
  const routes = {};
  for (const crew of [...new Set(items.map((i) => i.crew))]) {
    const left = items.filter((i) => i.crew === crew);
    const route = [left.shift()];
    while (left.length) {
      const here = centroid[route[route.length - 1].block];
      left.sort((a, b) => distanceM(here, centroid[a.block]) - distanceM(here, centroid[b.block]) || b.score - a.score);
      route.push(left.shift());
    }
    let meters = 0;
    for (let i = 1; i < route.length; i++) meters += distanceM(centroid[route[i - 1].block], centroid[route[i].block]);
    routes[crew] = { stops: route.map((r) => ({ rank: r.rank, key: r.key, id: r.id, block: r.block, action: r.action, asset: r.asset })), walkMeters: Math.round(meters) };
  }
  return { generatedAt: new Date(asOf).toISOString(), weekOf: weekStart(asOf), items, routes };
}

export function weekStart(ms) {
  const d = new Date(ms + 9 * 3600000); // KST
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

// F4 Before / After: did reports on this block (or for this asset) drop after the fix?
export function beforeAfter(reports, { block, asset, at, windowDays = 14, asOf = Date.now() }) {
  const fixAt = Date.parse(at);
  const real = reports.filter((r) => !r.duplicateOf && (asset ? r.asset === asset : r.block === block));
  const before = real.filter((r) => Date.parse(r.reportedAt) >= fixAt - windowDays * DAY && Date.parse(r.reportedAt) < fixAt);
  const afterEnd = Math.min(fixAt + windowDays * DAY, asOf);
  const afterDays = Math.max(0, (afterEnd - fixAt) / DAY);
  const after = real.filter((r) => Date.parse(r.reportedAt) > fixAt && Date.parse(r.reportedAt) <= afterEnd);
  const perWeek = (n, days) => (days > 0 ? Math.round((n * 7 * 10) / days) / 10 : null);
  return {
    subject: asset || block,
    fixedAt: new Date(fixAt).toISOString(),
    windowDays,
    before: { reports: before.length, perWeek: perWeek(before.length, windowDays), byCategory: count(before) },
    after: { reports: after.length, perWeek: perWeek(after.length, afterDays), byCategory: count(after), daysObserved: Math.round(afterDays) },
    complete: afterDays >= windowDays,
    note: afterDays < windowDays ? `Only ${Math.round(afterDays)} of ${windowDays} days observed after the fix so far.` : null,
  };
}
const count = (rs) => rs.reduce((m, r) => ((m[r.category] = (m[r.category] || 0) + 1), m), {});
