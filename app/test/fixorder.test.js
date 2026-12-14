import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runPatterns } from '../src/lib/patterns.js';
import { buildFixOrder, beforeAfter, weekStart } from '../src/lib/fixorder.js';

const d = JSON.parse(readFileSync(new URL('../src/data/district.json', import.meta.url)));
const asOf = Date.parse('2026-12-13T00:00:00Z');
const patterns = runPatterns({ reports: d.reports, interventions: d.interventions, blocks: d.blocks, assets: d.assets, asOf });
const iso = (daysAgo) => new Date(asOf - daysAgo * 86400000).toISOString();

test('old graffiti outranks fresh litter because disorder spreads here', () => {
  const open = [
    { id: 'a', category: 'Litter', block: 'A-1', reportedAt: iso(1), summary: 'bags' },
    { id: 'b', category: 'Graffiti', block: 'C-3', reportedAt: iso(6), summary: 'tags' },
  ];
  const o = buildFixOrder(open, patterns, d, { asOf });
  assert.equal(o.items[0].id, 'b');
  assert.match(o.items[0].reasons.join(' '), /more litter/);
});

test('repeat-failure assets are flagged for replacement', () => {
  const bench = patterns.results.find((r) => r.id === 'repeat-failure').assets[0].asset;
  const o = buildFixOrder([{ id: 'c', category: 'Damage', block: bench.split('-')[1].replace(/(\w)(\d)/, '$1-$2'), asset: bench, reportedAt: iso(1) }], patterns, d, { asOf });
  assert.equal(o.items[0].action, 'Replace asset');
});

test('every crew gets one route that visits each of its items once', () => {
  const open = d.reports.slice(-30).map((r, i) => ({ ...r, id: `x${i}`, reportedAt: iso(i % 9) }));
  const o = buildFixOrder(open, patterns, d, { asOf });
  const routed = Object.values(o.routes).flatMap((r) => r.stops.map((s) => s.rank)).sort((a, b) => a - b);
  assert.deepEqual(routed, o.items.map((i) => i.rank));
});

test('before/after counts and flags incomplete windows', () => {
  const r = beforeAfter(d.reports, { block: 'C-5', at: '2026-09-24T00:00:00Z', asOf });
  assert.ok(r.before.reports > r.after.reports);
  const early = beforeAfter(d.reports, { block: 'C-5', at: iso(3), asOf });
  assert.equal(early.complete, false);
  assert.match(early.note, /Only 3 of 14 days/);
});

test('weeks start on Monday (KST)', () => {
  assert.equal(weekStart(Date.parse('2026-12-13T16:00:00Z')), '2026-12-14'); // Mon 01:00 KST
  assert.equal(weekStart(Date.parse('2026-12-13T14:00:00Z')), '2026-12-07'); // Sun 23:00 KST
});
