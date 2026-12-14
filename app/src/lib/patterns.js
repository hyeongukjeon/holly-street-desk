// F2 Pattern Radar: test urban-research patterns on the team's own report data.
// Everything here is deterministic arithmetic. Rovo only explains these numbers; it never computes them.
//
// Report shape: { id, category, block, asset, reportedAt, resolvedAt?, duplicateOf?, summary? }
// Intervention shape: { block, kind, completedAt }

const DAY = 86400000;
const t = (iso) => Date.parse(iso);
const KST_OFFSET = 9 * 3600000;
const kstHour = (iso) => new Date(t(iso) + KST_OFFSET).getUTCHours();
const round = (x, d = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
const fmtP = (p) => (p === null ? 'n/a' : p < 0.001 ? 'p<0.001' : `p=${round(p, 3)}`);
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

export const CAVEAT = 'Observational data from this district, not proof of cause.';

export const PATTERN_LIBRARY = [
  {
    id: 'disorder-contagion',
    name: 'Disorder spreads',
    source: 'Keizer, Lindenberg & Steg (2008), "The Spreading of Disorder", Science 322:1681. Field experiments in Groningen.',
    hypothesis: 'Visible disorder that is left alone (graffiti) is followed by more disorder nearby (litter).',
    method: 'Compare litter reports in the same block in the 14 days after a graffiti report, for graffiti left more than 5 days vs. cleaned within 2 days. Permutation test, 2,000 shuffles.',
    limits: 'Blocks with slow cleanup may differ in other ways (foot traffic, nightlife). Small samples swing easily.',
  },
  {
    id: 'care-signal',
    name: 'Care is noticed',
    source: 'Branas et al. (2018), "Citywide cluster randomized trial to restore blighted vacant land", PNAS 115(12):2946. Philadelphia.',
    hypothesis: 'Blocks that get visibly cleaned up and greened see fewer problems afterwards.',
    method: 'Reports per 30 days in the 60 days before vs. after each cleanup, compared with the same change on all other blocks (difference-in-differences).',
    limits: 'Seasonal changes and other city work can move both groups. Needs at least two treated blocks.',
  },
  {
    id: 'repeat-failure',
    name: 'Repeat failures',
    source: 'Maintenance practice (repeat-failure analysis).',
    hypothesis: 'An asset that keeps breaking should be replaced or redesigned, not patched again.',
    method: 'Assets with 3 or more damage reports inside any 90-day window.',
    limits: 'Duplicate reports are excluded; a single vandalism night can look like a weak part.',
  },
  {
    id: 'light-safety',
    name: 'Dark streets feel unsafe',
    source: 'Street lighting and safety literature, e.g. Chalfin et al. (2021), Journal of Quantitative Criminology 38:127 (New York City).',
    hypothesis: 'While a streetlight is out, people report feeling unsafe at night more often on that block.',
    method: 'Night-time (21:00-05:00) safety reports on the block during each outage vs. the same number of days before it.',
    limits: 'Few outages; reporting depends on who walks there at night.',
  },
  {
    id: 'shade-seating',
    name: 'People stay where there is shade and seating',
    source: 'Whyte (1980), The Social Life of Small Urban Spaces.',
    hypothesis: 'Plazas without shade get more seating and shade complaints, mostly in the afternoon.',
    method: 'Seating & shade reports per plaza zone, no-shade plazas vs. plazas with shade, and the afternoon (13:00-17:00) share.',
    limits: 'Very few plazas; this needs a full summer of reports before it can say much.',
  },
];

// ---------- helpers ----------
function seededRandom(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** One-sided permutation test: P(mean(A) - mean(B) >= observed) under random relabeling. */
export function permutationP(a, b, iterations = 2000, seed = 7) {
  const observed = mean(a) - mean(b);
  const all = [...a, ...b];
  const rnd = seededRandom(seed);
  let hits = 0;
  for (let i = 0; i < iterations; i++) {
    for (let j = all.length - 1; j > 0; j--) {
      const k = Math.floor(rnd() * (j + 1));
      [all[j], all[k]] = [all[k], all[j]];
    }
    const d = mean(all.slice(0, a.length)) - mean(all.slice(a.length));
    if (d >= observed - 1e-12) hits++;
  }
  return (hits + 1) / (iterations + 1);
}

const real = (reports) => reports.filter((r) => !r.duplicateOf);

// ---------- patterns ----------
export function disorderContagion(reports, { asOf, slowDays = 5, quickDays = 2, windowDays = 14 } = {}) {
  const rs = real(reports);
  const litter = rs.filter((r) => r.category === 'Litter');
  const slow = [];
  const quick = [];
  const slowBlocks = new Map();
  for (const g of rs.filter((r) => r.category === 'Graffiti' && r.block)) {
    const start = t(g.reportedAt);
    if (asOf && start + windowDays * DAY > asOf) continue; // follow-up window not complete yet
    const fixedAt = g.resolvedAt ? t(g.resolvedAt) : asOf;
    const dwell = (fixedAt - start) / DAY;
    const after = litter.filter((l) => l.block === g.block && t(l.reportedAt) > start && t(l.reportedAt) <= start + windowDays * DAY).length;
    if (dwell > slowDays) {
      slow.push(after);
      slowBlocks.set(g.block, (slowBlocks.get(g.block) || 0) + 1);
    } else if (dwell <= quickDays) quick.push(after);
  }
  const ratio = mean(slow) / Math.max(mean(quick), 0.1);
  const enough = slow.length >= 5 && quick.length >= 5;
  const p = enough ? permutationP(slow, quick) : null;
  const verdict = !enough ? 'insufficient' : ratio >= 1.5 && p < 0.05 ? 'supported' : 'not-seen';

  // Blocks at risk right now: graffiti open longer than quickDays
  const openGraffiti = rs
    .filter((r) => r.category === 'Graffiti' && r.block && !r.resolvedAt && asOf && (asOf - t(r.reportedAt)) / DAY > quickDays)
    .map((r) => ({ block: r.block, report: r.id, daysOpen: round((asOf - t(r.reportedAt)) / DAY, 1) }));

  return {
    id: 'disorder-contagion',
    verdict,
    n: { slowEpisodes: slow.length, quickEpisodes: quick.length },
    effect: { litterAfterSlow: round(mean(slow)), litterAfterQuick: round(mean(quick)), ratio: round(ratio, 1), p: round(p, 3) },
    blocks: [...slowBlocks.entries()].sort((a, b) => b[1] - a[1]).map(([block, episodes]) => ({ block, slowEpisodes: episodes })),
    atRisk: openGraffiti,
    summary:
      verdict === 'supported'
        ? `When graffiti stayed up more than ${slowDays} days, the same block got ${round(mean(slow), 1)} litter reports in the next ${windowDays} days, vs. ${round(mean(quick), 1)} when it was cleaned within ${quickDays} days (${round(ratio, 1)}x, ${slow.length} vs. ${quick.length} episodes, ${fmtP(p)}).`
        : verdict === 'insufficient'
          ? `Not enough graffiti episodes yet (${slow.length} slow, ${quick.length} quick; need 5 of each).`
          : `No clear difference: ${round(mean(slow), 1)} vs. ${round(mean(quick), 1)} litter reports after slow vs. quick cleanup (${fmtP(p)}).`,
  };
}

export function careSignal(reports, interventions, blocks, { asOf, windowDays = 60 } = {}) {
  const rs = real(reports);
  const rate = (block, from, to) => (rs.filter((r) => r.block === block && t(r.reportedAt) >= from && t(r.reportedAt) < to).length * 30) / ((to - from) / DAY);
  const rows = [];
  for (const iv of interventions) {
    const at = t(iv.completedAt);
    const end = Math.min(at + windowDays * DAY, asOf || Infinity);
    if ((end - at) / DAY < 21) continue; // need at least 3 weeks after
    const before = rate(iv.block, at - windowDays * DAY, at);
    const after = rate(iv.block, at + 3 * DAY, end); // skip the work days themselves
    const others = blocks.filter((b) => !interventions.some((x) => x.block === b.code)).map((b) => b.code);
    const cBefore = mean(others.map((b) => rate(b, at - windowDays * DAY, at)));
    const cAfter = mean(others.map((b) => rate(b, at + 3 * DAY, end)));
    rows.push({
      block: iv.block,
      kind: iv.kind,
      completedAt: iv.completedAt,
      before: round(before, 1),
      after: round(after, 1),
      change: round(before ? (after - before) / before : NaN),
      controlChange: round(cBefore ? (cAfter - cBefore) / cBefore : NaN),
    });
  }
  const did = mean(rows.map((r) => r.change - r.controlChange));
  const verdict = rows.length < 2 ? 'insufficient' : did <= -0.3 ? 'supported' : 'not-seen';
  return {
    id: 'care-signal',
    verdict,
    n: { treatedBlocks: rows.length },
    effect: { avgChangeTreated: round(mean(rows.map((r) => r.change))), avgChangeOthers: round(mean(rows.map((r) => r.controlChange))), difference: round(did) },
    blocks: rows,
    summary:
      verdict === 'insufficient'
        ? `Only ${rows.length} cleanup${rows.length === 1 ? '' : 's'} with enough follow-up; need 2.`
        : `After cleanup, reports on the ${rows.length} treated blocks changed by ${Math.round(mean(rows.map((r) => r.change)) * 100)}%, while other blocks changed by ${Math.round(mean(rows.map((r) => r.controlChange)) * 100)}% over the same weeks.`,
  };
}

export function repeatFailure(reports, assets, { windowDays = 90, threshold = 3 } = {}) {
  const byAsset = new Map();
  for (const r of real(reports)) if (r.category === 'Damage' && r.asset) (byAsset.get(r.asset) || byAsset.set(r.asset, []).get(r.asset)).push(t(r.reportedAt));
  const hits = [];
  for (const [asset, times] of byAsset) {
    times.sort((a, b) => a - b);
    let best = 0;
    for (let i = 0, j = 0; j < times.length; j++) {
      while (times[j] - times[i] > windowDays * DAY) i++;
      best = Math.max(best, j - i + 1);
    }
    if (best >= threshold) {
      const a = assets.find((x) => x.key === asset);
      hits.push({ asset, type: a?.type || null, block: a?.block || null, damageIn90Days: best, totalDamage: times.length, installedYear: a?.installedYear || null });
    }
  }
  hits.sort((a, b) => b.damageIn90Days - a.damageIn90Days);
  return {
    id: 'repeat-failure',
    verdict: hits.length ? 'supported' : 'not-seen',
    n: { assetsWithDamage: byAsset.size },
    effect: { flagged: hits.length },
    assets: hits,
    summary: hits.length
      ? `${hits.length} asset${hits.length === 1 ? '' : 's'} broke ${threshold}+ times within ${windowDays} days: ${hits.map((h) => `${h.asset} (${h.damageIn90Days}x)`).join(', ')}. Consider replacing instead of repairing.`
      : 'No asset broke 3 or more times within 90 days.',
  };
}

const UNSAFE = /unsafe|dark|scared|afraid|무섭|어두/i;
export function lightSafety(reports) {
  const rs = real(reports);
  const night = (r) => {
    const h = kstHour(r.reportedAt);
    return h >= 21 || h < 5;
  };
  const safety = rs.filter((r) => r.block && (r.category === 'Other' || r.category === 'Lighting') && UNSAFE.test(r.summary || '') && night(r));
  const rows = [];
  for (const o of rs.filter((r) => r.category === 'Lighting' && r.block && r.resolvedAt)) {
    const s = t(o.reportedAt);
    const e = t(o.resolvedAt);
    const days = (e - s) / DAY;
    if (days < 2) continue;
    const during = safety.filter((x) => x !== o && x.block === o.block && t(x.reportedAt) > s && t(x.reportedAt) <= e).length;
    const before = safety.filter((x) => x.block === o.block && t(x.reportedAt) > s - days * DAY && t(x.reportedAt) <= s).length;
    rows.push({ block: o.block, outage: o.id, days: round(days, 1), nightSafetyDuring: during, nightSafetyBefore: before });
  }
  const during = rows.reduce((a, r) => a + r.nightSafetyDuring, 0);
  const before = rows.reduce((a, r) => a + r.nightSafetyBefore, 0);
  const verdict = rows.length < 2 || during + before < 5 ? 'insufficient' : during >= 2 * Math.max(before, 1) ? 'supported' : 'not-seen';
  return {
    id: 'light-safety',
    verdict,
    n: { outages: rows.length, safetyReports: during + before },
    effect: { duringOutages: during, sameDaysBefore: before },
    blocks: rows.filter((r) => r.nightSafetyDuring > 0),
    summary:
      verdict === 'insufficient'
        ? `Too few outages or night safety reports to tell (${rows.length} outages, ${during + before} reports).`
        : `During ${rows.length} streetlight outages there were ${during} night-time safety reports on those blocks, vs. ${before} in the same number of days before.`,
  };
}

export function shadeSeating(reports, assets) {
  const plazas = assets.filter((a) => a.type === 'Plaza Zone');
  const noShade = new Set(plazas.filter((p) => p.shade === 'none').map((p) => p.block));
  const shaded = new Set(plazas.filter((p) => p.shade && p.shade !== 'none').map((p) => p.block));
  const rs = real(reports).filter((r) => r.category === 'Seating & Shade');
  const a = rs.filter((r) => noShade.has(r.block));
  const b = rs.filter((r) => shaded.has(r.block));
  const afternoon = (xs) => (xs.length ? xs.filter((r) => kstHour(r.reportedAt) >= 13 && kstHour(r.reportedAt) < 17).length / xs.length : NaN);
  const perPlaza = (xs, set) => (set.size ? xs.length / set.size : NaN);
  const verdict = noShade.size < 2 || a.length + b.length < 20 ? 'insufficient' : perPlaza(a, noShade) >= 2 * perPlaza(b, shaded) ? 'supported' : 'not-seen';
  return {
    id: 'shade-seating',
    verdict,
    n: { plazasNoShade: noShade.size, plazasShaded: shaded.size, reports: a.length + b.length },
    effect: { perNoShadePlaza: round(perPlaza(a, noShade), 1), perShadedPlaza: round(perPlaza(b, shaded), 1), afternoonShareNoShade: round(afternoon(a)) },
    blocks: [...noShade].map((block) => ({ block, reports: a.filter((r) => r.block === block).length })),
    summary:
      verdict === 'insufficient'
        ? `Early signal only: the no-shade plaza had ${a.length} seating/shade requests (${Math.round(afternoon(a) * 100)}% in the afternoon) vs. ${round(perPlaza(b, shaded), 1)} per shaded plaza, but ${noShade.size} no-shade plaza is too few to judge.`
        : `No-shade plazas got ${round(perPlaza(a, noShade), 1)} seating/shade requests each vs. ${round(perPlaza(b, shaded), 1)} for shaded plazas.`,
  };
}

/** Per-block numbers used by the map, the fix order and the Rovo actions. */
export function blockMetrics(reports, blocks, { asOf }) {
  const rs = real(reports);
  return blocks.map((b) => {
    const mine = rs.filter((r) => r.block === b.code);
    const open = mine.filter((r) => !r.resolvedAt);
    const last30 = mine.filter((r) => asOf - t(r.reportedAt) <= 30 * DAY).length;
    const prev30 = mine.filter((r) => asOf - t(r.reportedAt) > 30 * DAY && asOf - t(r.reportedAt) <= 60 * DAY).length;
    const byCat = {};
    for (const r of mine) byCat[r.category] = (byCat[r.category] || 0) + 1;
    return {
      block: b.code,
      street: b.street,
      total: mine.length,
      open: open.length,
      openReports: open.map((r) => ({ id: r.id, category: r.category, asset: r.asset, daysOpen: round((asOf - t(r.reportedAt)) / DAY, 1) })),
      last30,
      prev30,
      byCategory: byCat,
    };
  });
}

export function runPatterns({ reports, interventions = [], blocks, assets, asOf = Date.now() }) {
  const results = [
    disorderContagion(reports, { asOf }),
    careSignal(reports, interventions, blocks, { asOf }),
    repeatFailure(reports, assets),
    lightSafety(reports),
    shadeSeating(reports, assets),
  ].map((r) => ({ ...PATTERN_LIBRARY.find((p) => p.id === r.id), ...r, caveat: CAVEAT }));
  return { computedAt: new Date(asOf).toISOString(), reportCount: reports.length, results, blocks: blockMetrics(reports, blocks, { asOf }) };
}
