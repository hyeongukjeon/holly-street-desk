// Writes the same payload the getMapData resolver returns, from live demo-site data, for local map previews.
import { readFileSync, writeFileSync } from 'node:fs';
import { api } from './env.mjs';
import { store } from './local-store.mjs';
import * as svc from '../app/src/lib/service.js';
const district = JSON.parse(readFileSync(new URL('../app/src/data/district.json', import.meta.url)));
const ctx = { jira: api, confluence: api, store, district, config: { projectKeys: ['STREET'] } };
const patterns = await svc.refreshPatterns(ctx);
const order = await svc.fixOrder(ctx);
const risk = new Set(patterns.results.filter((r) => r.verdict === 'supported').flatMap((r) => (r.atRisk || []).map((x) => x.block)));
const cared = new Set((patterns.results.find((r) => r.id === 'care-signal')?.blocks || []).map((b) => b.block));
const repeat = new Set((patterns.results.find((r) => r.id === 'repeat-failure')?.assets || []).map((a) => a.asset));
const out = {
  attribution: district.attribution,
  blocks: district.blocks.map((b) => { const m = patterns.blocks.find((x) => x.block === b.code) || {}; return { code: b.code, street: b.street, polygon: b.polygon, centroid: b.centroid, open: m.open || 0, last30: m.last30 || 0, prev30: m.prev30 || 0, risk: risk.has(b.code), cared: cared.has(b.code), openReports: m.openReports || [] }; }),
  assets: district.assets.map((a) => ({ key: a.key, type: a.type, block: a.block, lonlat: a.lonlat, repeat: repeat.has(a.key) })),
  fixOrder: order.items.slice(0, 10).map((i) => ({ rank: i.rank, key: i.key, block: i.block, action: i.action, crew: i.crew })),
  patterns: patterns.results.map((r) => ({ name: r.name, verdict: r.verdict })),
};
writeFileSync(new URL('../app/static/map/dev/mock-data.json', import.meta.url), JSON.stringify(out));
console.log('mock written', out.blocks.length, out.fixOrder.length);
