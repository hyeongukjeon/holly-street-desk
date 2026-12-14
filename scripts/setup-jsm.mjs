// Creates the "Holly Street Desk" JSM project (key STREET) with one request type per report category.
import { writeFileSync } from 'node:fs';
import { api } from './env.mjs';

const KEY = 'STREET';
const me = await api('GET', '/rest/api/3/myself');
let project = await api('GET', `/rest/api/3/project/${KEY}`, undefined, { ok404: true });
if (!project || project.errorMessages) {
  for (const tpl of ['com.atlassian.servicedesk:simplified-facilities-service-desk', 'com.atlassian.servicedesk:simplified-general-service-desk', 'com.atlassian.servicedesk:simplified-it-service-management']) {
    try {
      await api('POST', '/rest/api/3/project', {
        key: KEY, name: 'Holly Street Desk', projectTypeKey: 'service_desk', projectTemplateKey: tpl,
        leadAccountId: me.accountId, assigneeType: 'UNASSIGNED',
        description: 'Street reports from citizens and crews (simulated demo district: Seongsu-dong, Seoul).',
      });
      console.log('created with', tpl); break;
    } catch (e) { console.log('template failed', tpl, e.message.slice(0, 200)); }
  }
  project = await api('GET', `/rest/api/3/project/${KEY}`);
}
console.log('project', project.id, project.key, project.style, (project.issueTypes || []).map((i) => `${i.name}:${i.id}`).join(', '));
const sd = (await api('GET', '/rest/servicedeskapi/servicedesk?limit=100')).values.find((v) => v.projectKey === KEY);
console.log('servicedesk', sd.id);
const rts = (await api('GET', `/rest/servicedeskapi/servicedesk/${sd.id}/requesttype?limit=100`)).values;
console.log('existing request types:', rts.map((r) => `${r.name}(${r.issueTypeId})`).join(', '));
writeFileSync(new URL('../data/jsm-ids.json', import.meta.url), JSON.stringify({ projectId: project.id, projectKey: KEY, serviceDeskId: sd.id, issueTypes: project.issueTypes, requestTypes: rts.map((r) => ({ id: r.id, name: r.name, issueTypeId: r.issueTypeId })) }, null, 1));
