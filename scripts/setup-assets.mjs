// Local runner: creates the Holly Street Desk Assets schema on the demo site using the user's API token.
import { readFileSync, writeFileSync } from 'node:fs';
import { api } from './env.mjs';
import { setupAssets } from '../app/src/lib/assets-setup.js';
import { crewFor } from '../app/src/lib/triage.js';

const ws = (await api('GET', '/rest/servicedeskapi/assets/workspace')).values[0].workspaceId;
const base = `https://api.atlassian.com/jsm/assets/workspace/${ws}/v1`;
const assets = (method, path, body) => api(method, base + path, body);
const district = JSON.parse(readFileSync(new URL('../app/src/data/district.json', import.meta.url)));
const result = await setupAssets(assets, district, { crewFor, log: console.log });
writeFileSync(new URL('../data/assets-ids.json', import.meta.url), JSON.stringify({ workspaceId: ws, ...result }, null, 1));
console.log('done', { schemaId: result.schemaId, blocks: Object.keys(result.blocks).length, assets: Object.keys(result.assets).length });
