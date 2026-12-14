import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runPatterns, repeatFailure, disorderContagion, permutationP } from '../src/lib/patterns.js';

const d = JSON.parse(readFileSync(new URL('../src/data/district.json', import.meta.url)));
const asOf = Date.parse('2026-12-13T00:00:00Z');
const out = runPatterns({ reports: d.reports, interventions: d.interventions, blocks: d.blocks, assets: d.assets, asOf });
const byId = Object.fromEntries(out.results.map((r) => [r.id, r]));

test('planted patterns are found in the sample district', () => {
  assert.equal(byId['disorder-contagion'].verdict, 'supported');
  assert.equal(byId['care-signal'].verdict, 'supported');
  assert.equal(byId['light-safety'].verdict, 'supported');
  for (const b of d.planted.repeatBenches) assert.ok(byId['repeat-failure'].assets.some((a) => a.asset === b), b);
  const slowBlocks = byId['disorder-contagion'].blocks.map((b) => b.block);
  for (const b of d.planted.contagion) assert.ok(slowBlocks.includes(b), b);
});

test('small samples are reported as insufficient, not as findings', () => {
  assert.equal(byId['shade-seating'].verdict, 'insufficient');
  const tiny = disorderContagion(d.reports.slice(0, 20), { asOf });
  assert.equal(tiny.verdict, 'insufficient');
});

test('every result carries the causality caveat and its source', () => {
  for (const r of out.results) {
    assert.match(r.caveat, /not proof of cause/);
    assert.ok(r.source && r.method && r.summary);
  }
});

test('duplicates do not count toward repeat failures', () => {
  const r = [0, 1, 2].map((i) => ({ id: `x${i}`, category: 'Damage', asset: 'BEN-A1-01', reportedAt: `2026-10-0${i + 1}T00:00:00Z`, duplicateOf: i > 0 ? 'x0' : undefined }));
  assert.equal(repeatFailure(r, d.assets).assets.length, 0);
});

test('permutation test is deterministic and sane', () => {
  assert.ok(permutationP([5, 6, 7, 5, 6], [0, 1, 0, 1, 0]) < 0.01);
  assert.ok(permutationP([1, 0, 1, 0, 1], [0, 1, 0, 1, 1]) > 0.2);
  assert.equal(permutationP([3, 4, 5], [1, 2, 1]), permutationP([3, 4, 5], [1, 2, 1]));
});

test('block metrics cover every block', () => {
  assert.equal(out.blocks.length, 30);
  assert.ok(out.blocks.every((b) => b.total >= 0 && Array.isArray(b.openReports)));
});
