import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { triage, locate, crewFor } from '../src/lib/triage.js';

const district = JSON.parse(readFileSync(new URL('../src/data/district.json', import.meta.url)));
const bench = district.assets.find((a) => a.type === 'Bench' && a.block === 'C-2');
const lamp = district.assets.find((a) => a.type === 'Streetlight');

test('asset sticker id wins and fixes block', () => {
  const r = triage({ summary: 'Broken bench', description: `Sticker says ${bench.key.toLowerCase().replace(/-/g, '')}`, requestType: 'Damage', createdAt: '2026-12-12T03:00:00Z' }, district);
  assert.equal(r.asset, bench.key);
  assert.equal(r.block, 'C-2');
  assert.equal(r.crew, 'Central crew');
  assert.deepEqual(r.questions, []);
});

test('coordinates snap to the nearest light for lighting reports', () => {
  const [lon, lat] = lamp.lonlat;
  const r = triage({ summary: 'Light out', description: `https://maps.google.com/?q=${lat + 0.00005},${lon}`, requestType: 'Lighting', createdAt: '2026-12-12T03:00:00Z' }, district);
  assert.equal(r.locationMethod, 'coordinates');
  assert.equal(r.asset, lamp.key);
  assert.equal(r.crew, 'Electrical crew');
});

test('no location -> asks the reporter', () => {
  const r = triage({ summary: 'graffiti', description: 'someone sprayed tags', requestType: '', createdAt: '2026-12-12T03:00:00Z' }, district);
  assert.equal(r.category, 'Graffiti');
  assert.equal(r.block, null);
  assert.equal(r.questions.length, 1);
});

test('same asset + category within 7 days is a duplicate; older is not', () => {
  const recent = [
    { key: 'ST-1', category: 'Damage', block: 'C-2', asset: bench.key, createdAt: '2026-12-08T03:00:00Z' },
    { key: 'ST-0', category: 'Damage', block: 'C-2', asset: bench.key, createdAt: '2026-11-20T03:00:00Z' },
  ];
  const r = triage({ key: 'ST-2', summary: 'bench broken', description: bench.key, requestType: 'Damage', createdAt: '2026-12-12T03:00:00Z' }, district, recent);
  assert.equal(r.duplicateOf, 'ST-1');
  const r2 = triage({ key: 'ST-3', summary: 'bench broken', description: bench.key, requestType: 'Damage', createdAt: '2026-12-30T03:00:00Z' }, district, recent);
  assert.equal(r2.duplicateOf, null);
});

test('block code and crews', () => {
  assert.equal(locate('graffiti on block c-3 wall', district).block.code, 'C-3');
  assert.equal(crewFor('Litter', 'A-1'), 'North crew');
  assert.equal(crewFor('Litter', 'E-1'), 'South crew');
});

test('explicit category line beats keyword guessing', () => {
  const r = triage({ summary: 'Bags piling up near the tagged shutters', description: 'Litter. Block C-3.', requestType: null, createdAt: '2026-12-12T03:00:00Z' }, district);
  assert.equal(r.category, 'Litter');
  assert.equal(r.block, 'C-3');
});
