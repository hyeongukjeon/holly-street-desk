// A few "this week" simulated reports so the demo fix order has realistic spread-risk items.
import { api } from './env.mjs';
const DAY = 86400000;
const now = Date.now();
const items = [
  ['SIM-0401', 'Graffiti', 'Block C-3', 'Big spray tags on the shutters by the cafe', 6],
  ['SIM-0402', 'Graffiti', 'Block C-3', 'More tags on the utility box, same corner', 4],
  ['SIM-0403', 'Graffiti', 'Block B-2', 'Graffiti on the side wall of the parking lot', 3],
  ['SIM-0404', 'Litter', 'Block C-3', 'Bags and cups piling up near the tagged shutters', 2],
  ['SIM-0405', 'Lighting', 'Sticker: LGT-D5-01', 'Streetlight out, the alley is very dark at night', 2],
  ['SIM-0406', 'Damage', 'Sticker: BEN-E3-01', 'Bench seat cracked again', 1],
  ['SIM-0407', 'Litter', 'Block A-2', 'Overflowing bin after the weekend market', 1],
];
const existing = await api('POST', '/rest/api/3/search/jql', { jql: 'project = STREET AND labels = simulated', fields: ['summary'], properties: ['holly-sim'], maxResults: 100 });
const done = new Set((existing.issues || []).map((i) => i.properties?.['holly-sim']?.simId).filter(Boolean));
for (const [simId, cat, where, text, daysAgo] of items) {
  if (done.has(simId)) continue;
  const reportedAt = new Date(now - daysAgo * DAY).toISOString().replace(/\.\d+Z$/, 'Z');
  const issue = await api('POST', '/rest/api/3/issue', {
    fields: {
      project: { key: 'STREET' }, issuetype: { id: '10017' }, summary: `[Simulated] ${text}`, labels: ['simulated'],
      description: { type: 'doc', version: 1, content: [
        { type: 'paragraph', content: [{ type: 'text', text: `${cat}. ${where}.` }] },
        { type: 'paragraph', content: [{ type: 'text', text: `Simulated report ${simId}, reported ${daysAgo} day(s) ago. Demo data, not a real citizen report.` }] },
      ] },
    },
  });
  await api('PUT', `/rest/api/3/issue/${issue.key}/properties/holly-sim`, { simId, reportedAt });
  console.log(issue.key, simId, cat, where);
}
