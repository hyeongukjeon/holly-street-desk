// Turns the still-open simulated reports into real STREET issues (marked [Simulated]) so the fix order is actionable.
// Each issue carries the holly-sim property {simId, reportedAt} so the pattern engine keeps the original date.
import { readFileSync } from 'node:fs';
import { api } from './env.mjs';
const district = JSON.parse(readFileSync(new URL('../app/src/data/district.json', import.meta.url)));
const open = district.reports.filter((r) => !r.resolvedAt && !r.duplicateOf);
const existing = await api('POST', '/rest/api/3/search/jql', { jql: 'project = STREET AND labels = simulated', fields: ['summary'], properties: ['holly-sim'], maxResults: 100 });
const done = new Set((existing.issues || []).map((i) => i.properties?.['holly-sim']?.simId).filter(Boolean));
for (const r of open) {
  if (done.has(r.id)) continue;
  const where = r.asset ? `Sticker: ${r.asset}` : `Block ${r.block}`;
  const issue = await api('POST', '/rest/api/3/issue', {
    fields: {
      project: { key: 'STREET' },
      issuetype: { id: '10017' },
      summary: `[Simulated] ${r.summary}`,
      labels: ['simulated'],
      description: { type: 'doc', version: 1, content: [
        { type: 'paragraph', content: [{ type: 'text', text: `${r.category}. ${where}.` }] },
        { type: 'paragraph', content: [{ type: 'text', text: `Simulated report ${r.id}, originally reported ${r.reportedAt.slice(0, 10)} via ${r.channel}. Demo data, not a real citizen report.` }] },
      ] },
    },
  });
  await api('PUT', `/rest/api/3/issue/${issue.key}/properties/holly-sim`, { simId: r.id, reportedAt: r.reportedAt });
  console.log(issue.key, r.id, r.category, r.block, r.asset || '');
}
