// Writes the getHolly / getBlockDetail payloads from live demo-site data for the local dashboard preview.
import { readFileSync, writeFileSync } from 'node:fs';
import { api } from './env.mjs';
import { store } from './local-store.mjs';
import * as svc from '../app/src/lib/service.js';
const district = JSON.parse(readFileSync(new URL('../app/src/data/district.json', import.meta.url)));
const ctx = { jira: api, confluence: api, store, district, config: { projectKeys: ['STREET'] } };
await svc.refreshPatterns(ctx);
const view = await svc.hollyView(ctx);
view.order.approved = null; // preview the approval flow
const details = {};
for (const b of district.blocks) details[b.code] = await svc.blockDetail(ctx, b.code);
writeFileSync(new URL('../app/static/holly/dev/mock-data.json', import.meta.url), JSON.stringify({ view, details }));
console.log('mock written', view.blocks.length, view.order.items.length);
