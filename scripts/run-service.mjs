// Runs the app's service functions locally against the demo site (same code as the Forge functions).
// usage: node scripts/run-service.mjs <command> [json-args]
//   commands: load-history, patterns, weekly, fixorder, block, open, beforeafter, approve
import { readFileSync } from 'node:fs';
import { api } from './env.mjs';
import { store } from './local-store.mjs';
import * as svc from '../app/src/lib/service.js';

const district = JSON.parse(readFileSync(new URL('../app/src/data/district.json', import.meta.url)));
const ctx = { jira: api, confluence: api, store, district, config: { projectKeys: ['STREET'], spaceKey: 'HOLLY' } };
const [cmd, rawArgs] = process.argv.slice(2);
const args = rawArgs ? JSON.parse(rawArgs) : {};
const show = (x) => console.log(JSON.stringify(x, null, 1).slice(0, 4000));

if (cmd === 'load-history') {
  const chunks = {};
  for (const r of district.reports) (chunks[r.reportedAt.slice(0, 7)] ||= []).push(r);
  for (const [m, rows] of Object.entries(chunks)) await store.set(`history:${m}`, rows);
  await store.set('history:meta', { months: Object.keys(chunks).sort(), reports: district.reports.length, interventions: district.interventions, loadedAt: new Date().toISOString() });
  console.log('history loaded');
} else if (cmd === 'patterns') show((await svc.refreshPatterns(ctx)).results.map((r) => [r.id, r.verdict, r.summary]));
else if (cmd === 'weekly') show(await svc.weeklyRun(ctx));
else if (cmd === 'fixorder') show(await svc.fixOrder(ctx));
else if (cmd === 'block') show(await svc.blockSummary(ctx, args.block));
else if (cmd === 'open') show(await svc.openReports(ctx, args));
else if (cmd === 'beforeafter') show(await svc.beforeAfterFor(ctx, args));
else if (cmd === 'approve') show(await svc.approveFixOrder(ctx, args));
else console.log('unknown command');
