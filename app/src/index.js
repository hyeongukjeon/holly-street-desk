// Holly Street Desk: Forge backend entry points.
import api, { assumeTrustedRoute } from '@forge/api';
import { kvs } from '@forge/kvs';
import Resolver from '@forge/resolver';
import { Queue } from '@forge/events';
import district from './data/district.json';
import { handleNewReport, handleReporterReply, PROPERTY_KEY } from './lib/intake.js';
import { setupAssets } from './lib/assets-setup.js';
import { crewFor } from './lib/triage.js';
import * as svc from './lib/service.js';
import { beforeAfter, weekStart } from './lib/fixorder.js';

// ---------- adapters ----------
function requester(kind) {
  return async (method, path, body) => {
    const app = api.asApp();
    const call = kind === 'confluence' ? app.requestConfluence.bind(app) : app.requestJira.bind(app);
    const res = await call(assumeTrustedRoute(path), {
      method,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  };
}
const jira = requester('jira');
const confluence = requester('confluence');
const store = { get: (k) => kvs.get(k), set: (k, v) => kvs.set(k, v), delete: (k) => kvs.delete(k) };

const DEFAULT_CONFIG = { projectKeys: ['STREET'], crewAssignees: {}, spaceKey: 'HOLLY' };
async function getConfig() {
  return { ...DEFAULT_CONFIG, ...((await kvs.get('config')) || {}) };
}
async function ctx() {
  return { jira, confluence, store, district, config: await getConfig() };
}
const jobs = () => new Queue({ key: 'holly-setup' });

async function assetsBase() {
  const cached = await kvs.get('assets:workspaceId');
  if (cached) return `/jsm/assets/workspace/${cached}/v1`;
  const ws = await jira('GET', '/rest/servicedeskapi/assets/workspace');
  const id = ws.values?.[0]?.workspaceId;
  if (!id) throw new Error('Assets is not enabled on this site');
  await kvs.set('assets:workspaceId', id);
  return `/jsm/assets/workspace/${id}/v1`;
}
async function assets(method, path, body) {
  return jira(method, (await assetsBase()) + path, body);
}

/** Find the Assets object for one of our asset keys (needs the app to hold a role on the schema). */
async function assetsLookup(assetKey) {
  const ids = await kvs.get('assets:ids');
  if (ids?.assets?.[assetKey]) return ids.assets[assetKey];
  const r = await assets('POST', '/object/aql?maxResults=1&includeAttributes=false', { qlQuery: `objectSchemaKey = HSD AND Name = "${assetKey}"` });
  const o = r.values?.[0];
  return o ? { id: o.id, objectKey: o.objectKey } : null;
}

// ---------- product triggers ----------
export async function onIssueCreated(event) {
  const issueKey = event.issue?.key;
  if (!issueKey) return;
  const config = await getConfig();
  const projectKey = event.issue.fields?.project?.key;
  if (projectKey && config.projectKeys.length && !config.projectKeys.includes(projectKey)) return;
  try {
    // Our own alerts and crew routes are not street reports
    const issue = await jira('GET', `/rest/api/3/issue/${issueKey}?fields=labels`);
    if ((issue.fields.labels || []).some((l) => l === 'holly-alert' || l === 'holly-route')) return;
    await handleNewReport({ jira, store, district, config: { ...config, assetsLookup }, issueKey });
  } catch (e) {
    console.error('triage failed', issueKey, e.message);
  }
}

export async function onCommentCreated(event) {
  const issueKey = event.issue?.key;
  if (!issueKey) return;
  const config = await getConfig(); // project filter happens inside, after the issue is fetched
  try {
    await handleReporterReply({ jira, store, district, config: { ...config, assetsLookup }, issueKey });
  } catch (e) {
    console.error('re-triage failed', issueKey, e.message);
  }
}

// ---------- scheduled + queued work ----------
export async function weeklyTrigger() {
  try {
    await svc.weeklyRun(await ctx());
  } catch (e) {
    console.error('weekly run failed', e.message);
  }
}

export async function setupWorker(event) {
  const job = event?.body?.job || event?.job || 'assets';
  if (job === 'weekly') {
    await kvs.set('weekly:state', { state: 'running', startedAt: new Date().toISOString() });
    try {
      const out = await svc.weeklyRun(await ctx());
      await kvs.set('weekly:state', { state: 'done', finishedAt: new Date().toISOString(), out });
    } catch (e) {
      await kvs.set('weekly:state', { state: 'failed', error: e.message.slice(0, 500), finishedAt: new Date().toISOString() });
    }
    return;
  }
  if (job === 'approve') {
    try {
      const c = await ctx();
      const approved = await svc.approveFixOrder(c, { exclude: event.body.exclude || [] });
      await kvs.set('approve:state', { state: 'done', approved, finishedAt: new Date().toISOString() });
      try { await svc.publishFixOrder(c); } catch (e) { console.error('fix order page', e.message); }
    } catch (e) {
      await kvs.set('approve:state', { state: 'failed', error: e.message.slice(0, 500) });
    }
    return;
  }
  try {
    const result = await setupAssets(assets, district, { crewFor });
    await kvs.set('assets:ids', result);
    await kvs.set('assets:setup', { state: 'done', schemaId: result.schemaId, finishedAt: new Date().toISOString() });
  } catch (e) {
    await kvs.set('assets:setup', {
      state: 'failed',
      error: e.message.slice(0, 500),
      hint: 'If this is a 401/403: in Assets open the Holly Street Desk schema > Schema settings > Roles, add this app under Apps (Object Schema Managers), then try again.',
      finishedAt: new Date().toISOString(),
    });
  }
}

// ---------- UI resolvers ----------
const resolver = new Resolver();

resolver.define('getTriage', async ({ context }) => {
  const key = context.extension.issue.key;
  try {
    const prop = await jira('GET', `/rest/api/3/issue/${key}/properties/${PROPERTY_KEY}`);
    const t = prop.value;
    const block = t.block ? district.blocks.find((b) => b.code === t.block) : null;
    let blockNote = null;
    const patterns = await kvs.get('patterns:latest');
    if (patterns && block) {
      const m = patterns.blocks.find((b) => b.block === block.code);
      const hits = patterns.results.filter((r) => r.verdict === 'supported' && JSON.stringify([r.blocks, r.assets, r.atRisk]).includes(`"${block.code}"`));
      blockNote = { last30: m?.last30, prev30: m?.prev30, open: m?.open, patterns: hits.map((h) => h.name) };
    }
    // F4: once the report is resolved, compare reports on the same asset/block before vs after the fix
    let fix = null;
    const issue = await jira('GET', `/rest/api/3/issue/${key}?fields=resolutiondate`);
    if (issue.fields.resolutiondate && (t.asset || t.block)) {
      const c = await ctx();
      const { reports } = await svc.loadReports(c);
      fix = beforeAfter(reports, { block: t.block, asset: t.asset, at: issue.fields.resolutiondate });
    }
    return { triage: t, block: block ? { code: block.code, street: block.street, streetKo: block.streetKo } : null, blockNote, fix };
  } catch {
    return { triage: null };
  }
});

resolver.define('retriage', async ({ context }) => {
  const config = await getConfig();
  const t = await handleNewReport({ jira, store, district, config: { ...config, projectKeys: [], assetsLookup }, issueKey: context.extension.issue.key });
  return { triage: t };
});

resolver.define('getSettings', async () => {
  const config = await getConfig();
  const ids = await kvs.get('assets:ids');
  const history = await kvs.get('history:meta');
  const setup = await kvs.get('assets:setup');
  const weekly = await kvs.get('weekly:state');
  return { config, setup: setup || null, weekly: weekly || null, assetsReady: Boolean(ids), assetsSchemaId: ids?.schemaId || null, history: history || null, district: { blocks: district.blocks.length, assets: district.assets.length, reports: district.reports.length } };
});

resolver.define('saveSettings', async ({ payload }) => {
  const projectKeys = String(payload.projectKeys || '')
    .split(/[\s,]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  const config = { ...(await getConfig()), projectKeys, crewAssignees: payload.crewAssignees || {} };
  await kvs.set('config', config);
  return { config };
});

resolver.define('setupAssets', async () => {
  // Creating ~180 Assets objects takes longer than a UI call may run, so hand it to a queue worker.
  await kvs.set('assets:setup', { state: 'running', startedAt: new Date().toISOString() });
  await jobs().push({ body: { job: 'assets' } });
  return { ok: true, queued: true };
});

resolver.define('loadSampleHistory', async () => {
  // Simulated 6-month report history for the pattern engine (kept in app storage, not as Jira issues).
  const chunks = {};
  for (const r of district.reports) (chunks[r.reportedAt.slice(0, 7)] ||= []).push(r);
  for (const [month, rows] of Object.entries(chunks)) await kvs.set(`history:${month}`, rows);
  const meta = { months: Object.keys(chunks).sort(), reports: district.reports.length, interventions: district.interventions, loadedAt: new Date().toISOString() };
  await kvs.set('history:meta', meta);
  await kvs.delete('patterns:latest');
  return meta;
});

resolver.define('runWeekly', async () => {
  await kvs.set('weekly:state', { state: 'queued', startedAt: new Date().toISOString() });
  await jobs().push({ body: { job: 'weekly' } });
  return { queued: true };
});

resolver.define('getDashboard', async () => {
  const c = await ctx();
  const patterns = await svc.latestPatterns(c);
  const order = await svc.fixOrder(c);
  return {
    patterns: patterns.results.map(({ id, name, verdict, summary, source, n, caveat }) => ({ id, name, verdict, summary, source, n, caveat })),
    computedAt: patterns.computedAt,
    reportCount: patterns.reportCount,
    order: { weekOf: order.weekOf, items: order.items, routes: order.routes, approved: order.approved },
    weekly: (await kvs.get('weekly:state')) || null,
    approveState: (await kvs.get('approve:state')) || null,
  };
});

resolver.define('approveFixOrder', async ({ payload }) => {
  await kvs.set('approve:state', { state: 'running', startedAt: new Date().toISOString() });
  await jobs().push({ body: { job: 'approve', exclude: payload?.exclude || [] } });
  return { queued: true };
});

resolver.define('resetApproval', async () => {
  // Demo helper: lets the team lead approve this week's order again. Route work items already created stay.
  const week = weekStart(Date.now());
  await kvs.delete(`fixorder:approved:${week}`);
  await kvs.delete('approve:state');
  return { reset: week };
});

resolver.define('getHolly', async () => svc.hollyView(await ctx()));
resolver.define('getBlockDetail', async ({ payload }) => svc.blockDetail(await ctx(), String(payload?.block || '')));
resolver.define('getApproveState', async () => ({ approve: (await kvs.get('approve:state')) || null, weekly: (await kvs.get('weekly:state')) || null }));

resolver.define('getMapData', async () => {
  const c = await ctx();
  const patterns = await svc.latestPatterns(c);
  const order = await svc.fixOrder(c);
  const risk = new Set(patterns.results.filter((r) => r.verdict === 'supported').flatMap((r) => (r.atRisk || []).map((x) => x.block)));
  const cared = new Set((patterns.results.find((r) => r.id === 'care-signal')?.blocks || []).map((b) => b.block));
  const repeat = new Set((patterns.results.find((r) => r.id === 'repeat-failure')?.assets || []).map((a) => a.asset));
  return {
    attribution: district.attribution,
    blocks: district.blocks.map((b) => {
      const m = patterns.blocks.find((x) => x.block === b.code) || {};
      return { code: b.code, street: b.street, polygon: b.polygon, centroid: b.centroid, open: m.open || 0, last30: m.last30 || 0, prev30: m.prev30 || 0, risk: risk.has(b.code), cared: cared.has(b.code), openReports: m.openReports || [] };
    }),
    assets: district.assets.map((a) => ({ key: a.key, type: a.type, block: a.block, lonlat: a.lonlat, repeat: repeat.has(a.key) })),
    fixOrder: order.items.slice(0, 10).map((i) => ({ rank: i.rank, key: i.key, block: i.block, action: i.action, crew: i.crew })),
    patterns: patterns.results.map((r) => ({ name: r.name, verdict: r.verdict })),
  };
});

export const handler = resolver.getDefinitions();

// ---------- Rovo actions (also exposed as MCP tools) ----------
const str = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v));
const safe = (fn) => async (payload) => {
  try {
    return await fn(payload || {});
  } catch (e) {
    console.error('action failed', e.message);
    return { error: 'Holly could not get this data right now.', detail: e.message.slice(0, 200) };
  }
};

export const getFixOrder = safe(async (p) => {
  const order = await svc.fixOrder(await ctx());
  const limit = Math.min(Number(p.limit) || 10, 25);
  return {
    weekOf: order.weekOf,
    approved: order.approved,
    items: order.items.slice(0, limit).map(({ rank, key, id, block, category, asset, action, crew, daysOpen, score, reasons }) => ({ rank, report: key || `${id} (simulated)`, block, category, asset, action, crew, daysOpen, score, reasons })),
    routes: Object.fromEntries(Object.entries(order.routes).map(([crew, r]) => [crew, { stops: r.stops.length, walkMeters: r.walkMeters, blocks: r.stops.map((s) => s.block) }])),
    note: 'Scores are computed by code: severity + spread risk from Pattern Radar + waiting time. Explain using the reasons; do not invent numbers.',
  };
});

export const getBlockSummary = safe(async (p) => svc.blockSummary(await ctx(), str(p.block)));

export const getOpenReports = safe(async (p) => {
  const rows = await svc.openReports(await ctx(), { block: str(p.block) || undefined, category: str(p.category) || undefined });
  return { count: rows.length, reports: rows.slice(0, 30) };
});

export const getPatternResults = safe(async (p) => {
  const patterns = await svc.latestPatterns(await ctx());
  const id = str(p.pattern).toLowerCase();
  const results = patterns.results.filter((r) => !id || r.id.includes(id) || r.name.toLowerCase().includes(id));
  return { computedAt: patterns.computedAt, reportCount: patterns.reportCount, results: results.map(({ blocks, assets, atRisk, ...r }) => ({ ...r, blocks: (blocks || []).slice(0, 8), assets: (assets || []).slice(0, 8), atRisk: (atRisk || []).slice(0, 8) })) };
});

export const getBeforeAfter = safe(async (p) => svc.beforeAfterFor(await ctx(), { block: str(p.block).toUpperCase() || undefined, asset: str(p.asset).toUpperCase() || undefined }));

export const publishFixOrder = safe(async () => svc.publishFixOrder(await ctx()));

export const approveFixOrder = safe(async (p) => {
  const exclude = str(p.exclude).split(/[\s,]+/).filter(Boolean);
  await kvs.set('approve:state', { state: 'running', startedAt: new Date().toISOString() });
  await jobs().push({ body: { job: 'approve', exclude } });
  return { status: 'started', excluded: exclude, message: 'Crew route work items are being created now; they appear in the project within a minute.' };
});

export const mergeDuplicates = safe(async (p) => svc.mergeDuplicate(await ctx(), { issueKey: str(p.issueKey).toUpperCase(), duplicateOfKey: str(p.duplicateOfKey).toUpperCase() }));
