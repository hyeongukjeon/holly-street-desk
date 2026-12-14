// Runs the same intake code the Forge trigger runs, against the demo site, for one issue key.
// usage: node scripts/run-intake.mjs STREET-1 [STREET-2 ...]
import { readFileSync } from 'node:fs';
import { api } from './env.mjs';
import { store } from './local-store.mjs';
import { handleNewReport } from '../app/src/lib/intake.js';

const district = JSON.parse(readFileSync(new URL('../app/src/data/district.json', import.meta.url)));
const ids = JSON.parse(readFileSync(new URL('../data/assets-ids.json', import.meta.url)));
const jira = (m, p, b) => api(m, p, b);
const config = {
  projectKeys: ['STREET'],
  assetsLookup: async (k) => (ids.assets[k] ? { objectKey: ids.assets[k].objectKey } : null),
};
for (const issueKey of process.argv.slice(2)) {
  const r = await handleNewReport({ jira, store, district, config, issueKey });
  console.log(issueKey, JSON.stringify(r));
}
