// Files a test street report through the JSM API (as a customer would), prints its key.
// usage: node scripts/new-report.mjs <Category> "<summary>"
import { readFileSync } from 'node:fs';
import { api } from './env.mjs';
const ids = JSON.parse(readFileSync(new URL('../data/jsm-ids.json', import.meta.url)));
const [cat, summary] = process.argv.slice(2);
const r = await api('POST', '/rest/servicedeskapi/request', {
  serviceDeskId: ids.serviceDeskId, requestTypeId: ids.categoryRequestTypes[cat], requestFieldValues: { summary },
});
console.log(r.issueKey);
