// F1 Intake Triage: what happens when a new street report lands in the service project.
// Side effects go through two adapters so this runs both inside Forge and from a local script:
//   jira(method, path, body) -> parsed JSON (Jira + JSM REST, relative paths)
//   store: { get(key), set(key, value) }
import { triage } from './triage.js';
import { adfToText, adfDoc } from './adf.js';

export const PROPERTY_KEY = 'holly-triage';
const RECENT_KEY = 'reports:recent';
const RECENT_MAX = 300;

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function loadRecent(store) {
  return (await store.get(RECENT_KEY)) || [];
}

async function remember(store, entry) {
  const recent = (await loadRecent(store)).filter((r) => r.key !== entry.key);
  recent.unshift(entry);
  await store.set(RECENT_KEY, recent.slice(0, RECENT_MAX));
}

async function requestTypeName(jira, issueKey, cache) {
  try {
    const req = await jira('GET', `/rest/servicedeskapi/request/${issueKey}`);
    const id = req.requestTypeId;
    if (!id) return null;
    if (cache[id]) return cache[id];
    const rt = await jira('GET', `/rest/servicedeskapi/servicedesk/${req.serviceDeskId}/requesttype/${id}`);
    cache[id] = rt.name;
    return rt.name;
  } catch {
    return null; // not a JSM request (e.g. created by a crew member in Jira directly)
  }
}

function noteText(t) {
  const lines = [`Holly triage: ${t.category}`];
  if (t.block) lines.push(`Location: block ${t.block} (${t.street}), found by ${t.locationMethod.replace('-', ' ')}.`);
  else lines.push('Location: not found yet. Asked the reporter.');
  if (t.asset) lines.push(`Asset: ${t.asset} (${t.assetType}).`);
  if (t.duplicateOf) lines.push(`Duplicate of ${t.duplicateOf}: same asset, same problem, within 7 days.`);
  if (t.related.length) lines.push(`Related open reports on this block: ${t.related.join(', ')}.`);
  lines.push(`Routed to: ${t.crew}.`);
  return lines;
}

async function comment(jira, issueKey, isPublic, paragraphs) {
  try {
    await jira('POST', `/rest/servicedeskapi/request/${issueKey}/comment`, { body: paragraphs.join('\n\n'), public: isPublic });
  } catch {
    // Fallback (e.g. the caller is not a service project agent): platform API, visibility via the JSM property.
    await jira('POST', `/rest/api/3/issue/${issueKey}/comment`, {
      body: adfDoc(...paragraphs),
      properties: [{ key: 'sd.public.comment', value: { internal: !isPublic } }],
    });
  }
}

async function link(jira, type, inwardKey, outwardKey) {
  try {
    await jira('POST', '/rest/api/3/issueLink', { type: { name: type }, inwardIssue: { key: inwardKey }, outwardIssue: { key: outwardKey } });
  } catch { /* link type missing or already linked: not fatal */ }
}

/**
 * Triage one issue and write the result back to Jira.
 * @param config { projectKeys: string[], crewAssignees?: {crewName: accountId}, assetsLookup?: (assetKey)=>Promise<{objectKey,url}|null> }
 */
export async function handleNewReport({ jira, store, district, config, issueKey, rtCache = {}, now }) {
  const issue = await jira('GET', `/rest/api/3/issue/${issueKey}?fields=summary,description,created,project,labels,reporter`);
  const projectKey = issue.fields.project.key;
  if (config.projectKeys?.length && !config.projectKeys.includes(projectKey)) return { skipped: 'other project' };

  const rtName = await requestTypeName(jira, issueKey, rtCache);
  const report = {
    key: issueKey,
    summary: issue.fields.summary,
    description: adfToText(issue.fields.description),
    requestType: rtName,
    createdAt: now || issue.fields.created,
  };
  const recent = await loadRecent(store);
  const t = triage(report, district, recent);
  const assetRef = t.asset && config.assetsLookup ? await config.assetsLookup(t.asset).catch(() => null) : null;

  // 1) labels + assignee
  // Drop labels from an earlier triage of this issue so a re-run does not leave stale ones behind.
  const derived = /^(block-|asset-|crew-|cat-)|^(duplicate|needs-info)$/;
  const labels = new Set((issue.fields.labels || []).filter((l) => !derived.test(l)));
  labels.add('holly');
  if (t.block) labels.add(`block-${t.block}`);
  if (t.asset) labels.add(`asset-${t.asset}`);
  labels.add(`crew-${slug(t.crew)}`);
  labels.add(`cat-${slug(t.category)}`);
  if (t.duplicateOf) labels.add('duplicate');
  if (t.questions.length) labels.add('needs-info');
  const fields = { labels: [...labels] };
  const assignee = config.crewAssignees?.[t.crew];
  if (assignee && !t.duplicateOf) fields.assignee = { accountId: assignee };
  await jira('PUT', `/rest/api/3/issue/${issueKey}`, { fields });

  // 2) machine-readable result for the issue panel, JQL and Rovo actions
  const result = { ...t, requestType: rtName, assetObjectKey: assetRef?.objectKey || null, triagedAt: new Date().toISOString() };
  await jira('PUT', `/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEY}`, result);

  // 3) duplicates and related reports
  if (t.duplicateOf) {
    await link(jira, 'Duplicate', issueKey, t.duplicateOf);
    await comment(jira, issueKey, true, [
      'Thanks for reporting this. Someone already reported the same problem here, and a crew is on it.',
      `We linked your report to ${t.duplicateOf}, so you will hear when it is fixed.`,
    ]);
  }
  for (const r of t.related) await link(jira, 'Relates', issueKey, r);

  // 4) ask the reporter for what is missing
  if (t.questions.length) await comment(jira, issueKey, true, ['Thanks for the report. One quick question so we can send the right crew:', ...t.questions]);

  // 5) internal note for the team
  await comment(jira, issueKey, false, noteText(t));

  await remember(store, { key: issueKey, category: t.category, block: t.block, asset: t.asset, createdAt: report.createdAt, duplicateOf: t.duplicateOf });
  return result;
}

/** Re-locate after the reporter answers (comment created on a needs-info request). */
export async function handleReporterReply(args) {
  const { jira, issueKey } = args;
  const issue = await jira('GET', `/rest/api/3/issue/${issueKey}?fields=labels,comment`);
  if (!(issue.fields.labels || []).includes('needs-info')) return { skipped: 'no open question' };
  const comments = issue.fields.comment?.comments || [];
  const replies = comments.map((c) => adfToText(c.body)).join('\n');
  // Re-run with the replies appended to the description
  const wrapped = async (method, path, body) => {
    const res = await jira(method, path, body);
    if (method === 'GET' && path.startsWith(`/rest/api/3/issue/${issueKey}?`)) {
      res.fields.description = adfDoc(adfToText(res.fields.description), replies);
      res.fields.labels = (res.fields.labels || []).filter((l) => l !== 'needs-info' && !l.startsWith('block-') && !l.startsWith('asset-') && !l.startsWith('crew-'));
    }
    return res;
  };
  return handleNewReport({ ...args, jira: wrapped });
}
