// Orchestration shared by the Forge functions, the Rovo actions and the local scripts.
// ctx = { jira(method, path, body), confluence(method, path, body), store {get,set}, district, config, asOf? }
import { runPatterns, PATTERN_LIBRARY, CAVEAT } from './patterns.js';
import { buildFixOrder, beforeAfter, weekStart } from './fixorder.js';
import { adfDoc } from './adf.js';
import { PROPERTY_KEY } from './intake.js';

export const SIM_PROPERTY = 'holly-sim';
const now = (ctx) => ctx.asOf || Date.now();

// ---------- data ----------
async function loadHistory(ctx) {
  const meta = await ctx.store.get('history:meta');
  if (!meta) return [];
  const out = [];
  for (const m of meta.months) out.push(...((await ctx.store.get(`history:${m}`)) || []));
  return out;
}

async function loadLiveIssues(ctx) {
  const keys = ctx.config.projectKeys?.length ? ctx.config.projectKeys : ['STREET'];
  const issues = [];
  let nextPageToken;
  do {
    const page = await ctx.jira('POST', '/rest/api/3/search/jql', {
      jql: `project in (${keys.map((k) => `"${k}"`).join(',')}) AND labels = holly ORDER BY created DESC`,
      fields: ['summary', 'created', 'resolutiondate', 'status', 'statuscategorychangedate', 'labels'],
      properties: [PROPERTY_KEY, SIM_PROPERTY],
      maxResults: 100,
      ...(nextPageToken ? { nextPageToken } : {}),
    });
    issues.push(...(page.issues || []));
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && issues.length < 1000);
  return issues
    .map((i) => {
      const tri = i.properties?.[PROPERTY_KEY];
      const sim = i.properties?.[SIM_PROPERTY];
      if (!tri) return null;
      return {
        id: sim?.simId || i.key,
        key: i.key,
        category: tri.category,
        block: tri.block,
        asset: tri.asset,
        summary: i.fields.summary,
        reportedAt: sim?.reportedAt || i.fields.created,
        resolvedAt: i.fields.resolutiondate || (i.fields.status?.statusCategory?.key === 'done' ? i.fields.statuscategorychangedate || i.fields.created : undefined),
        duplicateOf: tri.duplicateOf || undefined,
        live: true,
      };
    })
    .filter(Boolean);
}

/** History from app storage merged with live Jira issues (a live issue replaces its simulated twin). */
export async function loadReports(ctx) {
  const [history, live] = await Promise.all([loadHistory(ctx), loadLiveIssues(ctx)]);
  const byId = new Map(history.map((r) => [r.id, r]));
  for (const r of live) byId.set(r.id, { ...byId.get(r.id), ...r });
  const reports = [...byId.values()].sort((a, b) => a.reportedAt.localeCompare(b.reportedAt));
  return { reports, historyCount: history.length, liveCount: live.length };
}

function openItems(reports) {
  const open = reports.filter((r) => !r.resolvedAt);
  const dupCount = new Map();
  for (const r of open) if (r.duplicateOf && typeof r.duplicateOf === 'string') dupCount.set(r.duplicateOf, (dupCount.get(r.duplicateOf) || 1) + 1);
  return open.filter((r) => !r.duplicateOf).map((r) => ({ ...r, reporters: dupCount.get(r.key) || 1 }));
}

// ---------- patterns ----------
export async function refreshPatterns(ctx) {
  const { reports, historyCount, liveCount } = await loadReports(ctx);
  const interventions = (await ctx.store.get('history:meta'))?.interventions || [];
  const result = runPatterns({ reports, interventions, blocks: ctx.district.blocks, assets: ctx.district.assets, asOf: now(ctx) });
  result.sources = { historyCount, liveCount };
  await ctx.store.set('patterns:latest', result);
  return result;
}

export async function latestPatterns(ctx, { maxAgeHours = 24 } = {}) {
  const cached = await ctx.store.get('patterns:latest');
  if (cached && now(ctx) - Date.parse(cached.computedAt) < maxAgeHours * 3600000) return cached;
  return refreshPatterns(ctx);
}

export async function fixOrder(ctx) {
  const [patterns, { reports }] = await Promise.all([latestPatterns(ctx), loadReports(ctx)]);
  const order = buildFixOrder(openItems(reports), patterns, ctx.district, { asOf: now(ctx) });
  const approved = await ctx.store.get(`fixorder:approved:${order.weekOf}`);
  return { ...order, approved: approved || null };
}

export async function blockSummary(ctx, code) {
  const block = ctx.district.blocks.find((b) => b.code.toLowerCase() === String(code || '').trim().toLowerCase());
  if (!block) return { error: `No block "${code}". Blocks are A-1 to E-6.` };
  const patterns = await latestPatterns(ctx);
  const m = patterns.blocks.find((b) => b.block === block.code);
  const mentions = patterns.results
    .filter((r) => JSON.stringify(r.blocks || r.assets || []).includes(`"${block.code}"`) || (r.atRisk || []).some((x) => x.block === block.code))
    .map((r) => ({ pattern: r.name, verdict: r.verdict, summary: r.summary }));
  const assets = ctx.district.assets.filter((a) => a.block === block.code).map((a) => `${a.key} (${a.type})`);
  return { block: block.code, street: block.street, streetKorean: block.streetKo, areaM2: block.areaM2, metrics: m, patterns: mentions, assets, caveat: CAVEAT };
}

export async function openReports(ctx, { block, category } = {}) {
  const { reports } = await loadReports(ctx);
  return openItems(reports)
    .filter((r) => (!block || r.block === block.toUpperCase()) && (!category || r.category.toLowerCase().startsWith(category.toLowerCase())))
    .map((r) => ({ key: r.key, id: r.id, category: r.category, block: r.block, asset: r.asset, summary: r.summary, daysOpen: Math.round(((now(ctx) - Date.parse(r.reportedAt)) / 86400000) * 10) / 10, reporters: r.reporters }))
    .sort((a, b) => b.daysOpen - a.daysOpen);
}

export async function beforeAfterFor(ctx, { block, asset }) {
  const { reports } = await loadReports(ctx);
  const meta = await ctx.store.get('history:meta');
  const subject = asset ? reports.filter((r) => r.asset === asset) : reports.filter((r) => r.block === block);
  // the most recent fix: an intervention on the block, else the latest resolved report
  const iv = !asset && (meta?.interventions || []).filter((i) => i.block === block).sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0];
  const lastFix = subject.filter((r) => r.resolvedAt).sort((a, b) => b.resolvedAt.localeCompare(a.resolvedAt))[0];
  const at = iv?.completedAt || lastFix?.resolvedAt;
  if (!at) return { error: `No completed fix found for ${asset || block}.` };
  return { fix: iv ? `${iv.kind} on ${block}` : `${lastFix.category} fixed (${lastFix.key || lastFix.id})`, ...beforeAfter(reports, { block, asset, at, asOf: now(ctx) }), caveat: CAVEAT };
}

// ---------- Jira writes ----------
async function taskTypeId(ctx, projectKey) {
  const project = await ctx.jira('GET', `/rest/api/3/project/${projectKey}`);
  const types = await ctx.jira('GET', `/rest/api/3/issuetype/project?projectId=${project.id}`);
  const task = types.find((t) => t.untranslatedName === 'Task') || types.find((t) => !t.subtask && t.hierarchyLevel === 0);
  return task.id;
}

export async function raisePatternAlerts(ctx, patterns) {
  const projectKey = ctx.config.projectKeys?.[0] || 'STREET';
  const week = weekStart(now(ctx));
  const created = [];
  const RISK_PATTERNS = new Set(['disorder-contagion', 'repeat-failure', 'light-safety']); // patterns that call for action
  for (const r of patterns.results) {
    if (r.verdict !== 'supported' || !RISK_PATTERNS.has(r.id)) continue;
    const where = (r.atRisk?.length ? r.atRisk.map((x) => x.block) : (r.blocks || r.assets || []).map((x) => x.block || x.asset)).filter(Boolean);
    if (!where.length) continue;
    const memo = `alert:${r.id}:${week}`;
    if (await ctx.store.get(memo)) continue;
    const issue = await ctx.jira('POST', '/rest/api/3/issue', {
      fields: {
        project: { key: projectKey },
        issuetype: { id: await taskTypeId(ctx, projectKey) },
        summary: `Pattern Alert: ${r.name} (${[...new Set(where)].slice(0, 4).join(', ')})`,
        labels: ['holly-alert', `pattern-${r.id}`],
        description: adfDoc(r.summary, `Hypothesis: ${r.hypothesis}`, `Source: ${r.source}`, `How we checked: ${r.method}`, `Limits: ${r.limits}`, CAVEAT),
      },
    });
    await ctx.store.set(memo, issue.key);
    created.push({ pattern: r.id, key: issue.key });
  }
  return created;
}

export async function approveFixOrder(ctx, { exclude = [] } = {}) {
  const order = await fixOrder(ctx);
  if (order.approved) return { alreadyApproved: true, ...order.approved };
  const skip = new Set(exclude.map((s) => s.trim().toUpperCase()).filter(Boolean));
  const keep = order.items.filter((i) => !skip.has((i.key || i.id).toUpperCase()) && !skip.has(i.block));
  const projectKey = ctx.config.projectKeys?.[0] || 'STREET';
  const typeId = await taskTypeId(ctx, projectKey);
  const crews = {};
  for (const crew of [...new Set(keep.map((i) => i.crew))]) {
    const stops = order.routes[crew].stops.filter((s) => keep.some((k) => k.rank === s.rank));
    const lines = stops.map((s, i) => `${i + 1}. Block ${s.block}: ${s.action}${s.asset ? ` (${s.asset})` : ''}${s.key ? ` [${s.key}]` : ' [simulated report]'}`);
    const issue = await ctx.jira('POST', '/rest/api/3/issue', {
      fields: {
        project: { key: projectKey },
        issuetype: { id: typeId },
        summary: `${crew} route, week of ${order.weekOf} (${stops.length} stops)`,
        labels: ['holly-route', `crew-${crew.toLowerCase().replace(/[^a-z]+/g, '-').replace(/-$/, '')}`],
        description: adfDoc(`Approved fix order for ${crew}. Walk the stops in this order:`, ...lines, 'Ranked by Holly: severity, spread risk from Pattern Radar, and waiting time.'),
        ...(ctx.config.crewAssignees?.[crew] ? { assignee: { accountId: ctx.config.crewAssignees[crew] } } : {}),
      },
    });
    for (const s of stops) if (s.key) await ctx.jira('POST', '/rest/api/3/issueLink', { type: { name: 'Relates' }, inwardIssue: { key: issue.key }, outwardIssue: { key: s.key } }).catch(() => {});
    crews[crew] = { key: issue.key, stops: stops.length };
  }
  const approved = { weekOf: order.weekOf, approvedAt: new Date(now(ctx)).toISOString(), excluded: [...skip], crews };
  await ctx.store.set(`fixorder:approved:${order.weekOf}`, approved);
  return approved;
}

export async function mergeDuplicate(ctx, { issueKey, duplicateOfKey }) {
  await ctx.jira('POST', '/rest/api/3/issueLink', { type: { name: 'Duplicate' }, inwardIssue: { key: issueKey }, outwardIssue: { key: duplicateOfKey } });
  const issue = await ctx.jira('GET', `/rest/api/3/issue/${issueKey}?fields=labels`);
  await ctx.jira('PUT', `/rest/api/3/issue/${issueKey}`, { fields: { labels: [...new Set([...(issue.fields.labels || []), 'duplicate'])] } });
  try {
    const prop = await ctx.jira('GET', `/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEY}`);
    await ctx.jira('PUT', `/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEY}`, { ...prop.value, duplicateOf: duplicateOfKey });
  } catch { /* not triaged yet */ }
  return { merged: issueKey, into: duplicateOfKey };
}

// ---------- Confluence ----------
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const LOZENGE = { supported: ['Green', 'SEEN IN OUR DATA'], 'not-seen': ['Grey', 'NOT SEEN'], insufficient: ['Yellow', 'NOT ENOUGH DATA'] };
const status = (v) => `<ac:structured-macro ac:name="status"><ac:parameter ac:name="colour">${LOZENGE[v][0]}</ac:parameter><ac:parameter ac:name="title">${LOZENGE[v][1]}</ac:parameter></ac:structured-macro>`;

export function patternsPageBody(patterns) {
  const parts = [
    `<p>Holly checks published urban-research findings against this team's own street reports. The numbers below are computed by code from ${patterns.reportCount} reports (six months of simulated history plus ${patterns.sources?.liveCount ?? 0} reports in Jira). Last run: ${esc(patterns.computedAt.slice(0, 16).replace('T', ' '))} UTC.</p>`,
    `<ac:structured-macro ac:name="info"><ac:rich-text-body><p>${esc(CAVEAT)} Patterns marked "not enough data" are not used for ranking.</p></ac:rich-text-body></ac:structured-macro>`,
  ];
  for (const r of patterns.results) {
    parts.push(`<h2>${esc(r.name)} ${status(r.verdict)}</h2>`);
    parts.push(`<p><strong>Result:</strong> ${esc(r.summary)}</p>`);
    parts.push(`<table><tbody>
      <tr><th>Hypothesis</th><td>${esc(r.hypothesis)}</td></tr>
      <tr><th>Source</th><td>${esc(r.source)}</td></tr>
      <tr><th>How we check</th><td>${esc(r.method)}</td></tr>
      <tr><th>Limits</th><td>${esc(r.limits)}</td></tr>
      <tr><th>Sample</th><td>${esc(Object.entries(r.n).map(([k, v]) => `${k}: ${v}`).join(', '))}</td></tr>
    </tbody></table>`);
  }
  parts.push('<p><em>Street geometry © OpenStreetMap contributors (ODbL). Sample reports are simulated.</em></p>');
  return parts.join('\n');
}

export function fixOrderPageBody(order) {
  const rows = order.items
    .map((i) => `<tr><td>${i.rank}</td><td>${esc(i.key || `${i.id} (simulated)`)}</td><td>${esc(i.block)}</td><td>${esc(i.action)}${i.asset ? ` · ${esc(i.asset)}` : ''}</td><td>${esc(i.crew)}</td><td>${i.score}</td><td>${esc(i.reasons.join('; '))}</td></tr>`)
    .join('\n');
  const routes = Object.entries(order.routes)
    .map(([crew, r]) => `<li><strong>${esc(crew)}</strong> (${r.stops.length} stops, about ${r.walkMeters} m between blocks): ${r.stops.map((s) => esc(s.block)).join(' → ')}</li>`)
    .join('\n');
  return [
    `<p>Week of ${esc(order.weekOf)}. Ranked by severity, spread risk from <ac:link><ri:page ri:content-title="Urban Patterns" /><ac:plain-text-link-body><![CDATA[Urban Patterns]]></ac:plain-text-link-body></ac:link>, and waiting time. The team lead approves, edits or removes items before crews get their routes.</p>`,
    order.approved ? `<ac:structured-macro ac:name="tip"><ac:rich-text-body><p>Approved ${esc(order.approved.approvedAt.slice(0, 10))}: ${esc(Object.entries(order.approved.crews).map(([c, v]) => `${c} ${v.key}`).join(', '))}</p></ac:rich-text-body></ac:structured-macro>` : '<ac:structured-macro ac:name="note"><ac:rich-text-body><p>Not approved yet. Ask Holly "approve this week\'s fix order", or approve it on the Holly project page.</p></ac:rich-text-body></ac:structured-macro>',
    `<table><tbody><tr><th>#</th><th>Report</th><th>Block</th><th>Action</th><th>Crew</th><th>Score</th><th>Why</th></tr>${rows}</tbody></table>`,
    `<h2>Crew routes</h2><ul>${routes}</ul>`,
  ].join('\n');
}

async function hollySpace(ctx) {
  const key = ctx.config.spaceKey || 'HOLLY';
  let space = (await ctx.confluence('GET', `/wiki/api/v2/spaces?keys=${key}`)).results?.[0];
  if (!space) space = await ctx.confluence('POST', '/wiki/api/v2/spaces', { name: 'Holly Street Desk', key, description: { value: 'Urban patterns and weekly fix orders for the street team.', representation: 'plain' } });
  return space;
}

export async function upsertPage(ctx, title, body) {
  const space = await hollySpace(ctx);
  const found = (await ctx.confluence('GET', `/wiki/api/v2/pages?space-id=${space.id}&title=${encodeURIComponent(title)}&body-format=storage`)).results?.[0];
  let page;
  if (found) {
    page = await ctx.confluence('PUT', `/wiki/api/v2/pages/${found.id}`, { id: found.id, status: 'current', title, body: { representation: 'storage', value: body }, version: { number: found.version.number + 1, message: 'Updated by Holly' } });
  } else {
    page = await ctx.confluence('POST', '/wiki/api/v2/pages', { spaceId: space.id, status: 'current', title, ...(space.homepageId ? { parentId: space.homepageId } : {}), body: { representation: 'storage', value: body } });
  }
  return { id: page.id, title, url: page._links?.base ? page._links.base + page._links.webui : page._links?.webui };
}

export async function publishPatterns(ctx, patterns) {
  return upsertPage(ctx, 'Urban Patterns', patternsPageBody(patterns));
}

export async function publishFixOrder(ctx) {
  const order = await fixOrder(ctx);
  const page = await upsertPage(ctx, `Fix Order: week of ${order.weekOf}`, fixOrderPageBody(order));
  return { ...page, weekOf: order.weekOf, items: order.items.length };
}

/** Weekly job: recompute, publish, alert. */
export async function weeklyRun(ctx) {
  const patterns = await refreshPatterns(ctx);
  const out = { patterns: patterns.results.map((r) => ({ id: r.id, verdict: r.verdict })) };
  try { out.patternsPage = await publishPatterns(ctx, patterns); } catch (e) { out.patternsPageError = e.message; }
  try { out.alerts = await raisePatternAlerts(ctx, patterns); } catch (e) { out.alertsError = e.message; }
  try { out.fixOrderPage = await publishFixOrder(ctx); } catch (e) { out.fixOrderPageError = e.message; }
  await ctx.store.set('weekly:last', { ...out, ranAt: new Date().toISOString() });
  return out;
}

/** Everything the Holly dashboard (Custom UI) needs in one call. */
export async function hollyView(ctx) {
  const patterns = await latestPatterns(ctx);
  const order = await fixOrder(ctx);
  const risk = new Set(patterns.results.filter((r) => r.verdict === 'supported').flatMap((r) => (r.atRisk || []).map((x) => x.block)));
  const cared = new Set((patterns.results.find((r) => r.id === 'care-signal')?.blocks || []).map((b) => b.block));
  const repeat = new Set((patterns.results.find((r) => r.id === 'repeat-failure')?.assets || []).map((a) => a.asset));
  return {
    computedAt: patterns.computedAt,
    reportCount: patterns.reportCount,
    liveCount: patterns.sources?.liveCount ?? null,
    weekOf: order.weekOf,
    blocks: ctx.district.blocks.map((b) => {
      const m = patterns.blocks.find((x) => x.block === b.code) || {};
      return { code: b.code, street: b.street, streetKo: b.streetKo, polygon: b.polygon, centroid: b.centroid, open: m.open || 0, last30: m.last30 || 0, prev30: m.prev30 || 0, total: m.total || 0, risk: risk.has(b.code), cared: cared.has(b.code), openReports: (m.openReports || []).slice(0, 8) };
    }),
    assets: ctx.district.assets.map((a) => ({ key: a.key, type: a.type, block: a.block, lonlat: a.lonlat, repeat: repeat.has(a.key) })),
    order: { items: order.items, routes: order.routes, approved: order.approved },
    patterns: patterns.results.map((r) => ({ id: r.id, name: r.name, verdict: r.verdict, summary: r.summary, source: r.source, hypothesis: r.hypothesis, n: r.n, effect: r.effect, blocks: (r.blocks || []).slice(0, 8), assets: (r.assets || []).slice(0, 8), atRisk: (r.atRisk || []).slice(0, 8) })),
    attribution: 'Street geometry © OpenStreetMap contributors (ODbL). Reports are simulated.',
  };
}

export async function blockDetail(ctx, code) {
  const summary = await blockSummary(ctx, code);
  let ba = null;
  try { ba = await beforeAfterFor(ctx, { block: code }); } catch { /* no fix yet */ }
  return { ...summary, beforeAfter: ba && !ba.error ? ba : null };
}

export { PATTERN_LIBRARY };
