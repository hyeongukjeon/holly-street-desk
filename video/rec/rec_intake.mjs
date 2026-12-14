// Records: a citizen files a report in the JSM portal, Holly's triage in the agent view, and a duplicate.
import { open, startRec, forgeFrame } from './recorder.mjs';
import { execFileSync } from 'node:child_process';
const OUT = new URL('../out/rec', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const SITE = 'https://one-atlas-gzmr.atlassian.net';
const triaged = (key) => {
  for (let i = 0; i < 45; i++) {
    const out = execFileSync('node', ['-e', `import('file:///C:/Users/Hyeonguk/Desktop/Hackathon/Codegeist-StreetDesk/scripts/env.mjs').then(async({api})=>{const f=(await api('GET','/rest/api/3/issue/${key}?fields=labels')).fields;console.log(f.labels.includes('holly')?'yes':'no')})`], { encoding: 'utf8' }).trim();
    if (out.endsWith('yes')) return true;
    execFileSync('node', ['-e', 'setTimeout(()=>{},4000)']);
  }
  return false;
};

const { browser, page } = await open(`${SITE}/servicedesk/customer/portal/14/create/327`, { wait: 8000 });
// --- take 1: portal ---
const r1 = await startRec(page, 'portal', OUT);
await r1.hold(1200);
let p = await r1.box(page.locator('#summary')); await r1.click(p[0], p[1], 900);
await r1.type('Bench seat is broken, snapped in half', 60);
p = await r1.box(page.locator('#ak-editor-textarea')); await r1.click(p[0], p[1], 700);
await r1.type('Sticker on the bench says BEN-C6-01. Next to the bus stop, someone could get hurt.', 38);
await r1.hold(900);
p = await r1.box(page.getByRole('button', { name: '보내기' })); await r1.click(p[0], p[1], 900);
await page.waitForURL(/STREET-\d+/, { timeout: 30000, waitUntil: 'commit' });
await r1.hold(3500);
const key = page.url().match(/STREET-\d+/)[0];
console.log('portal', key, await r1.stop());

if (!triaged(key)) console.log('triage not seen yet for', key);

// --- take 2: agent view with the Holly panel ---
await page.goto(`${SITE}/jira/servicedesk/projects/STREET/queues/issue/${key}`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);
const add = page.getByRole('button', { name: /Holly Street Desk/ }).first();
if (await add.count()) { await add.click().catch(() => {}); await page.waitForTimeout(6000); }
const r2 = await startRec(page, 'triage', OUT);
await r2.hold(1500);
const fr = await forgeFrame(page, 'text=Found by').catch(() => null);
if (fr) {
  const el = fr.locator('text=Found by').first();
  await el.scrollIntoViewIfNeeded().catch(() => {});
  await r2.hold(800);
  p = await r2.box(el); if (p) await r2.move(p[0] + 120, p[1] - 40, 1200);
}
await r2.hold(4000);
// internal note in the activity
await page.mouse.wheel(0, 500); await r2.hold(3000);
console.log('triage', await r2.stop());

// --- take 3: a second person reports the same bench (via API), Holly marks it duplicate ---
const dupKey = execFileSync('node', ['C:/Users/Hyeonguk/Desktop/Hackathon/Codegeist-StreetDesk/scripts/new-report.mjs', 'Damage', 'Broken bench by the bus stop, BEN-C6-01'], { encoding: 'utf8' }).trim().split('\n').pop();
triaged(dupKey);
await page.goto(`${SITE}/jira/servicedesk/projects/STREET/queues/issue/${dupKey}`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);
const add2 = page.getByRole('button', { name: /Holly Street Desk/ }).first();
if (await add2.count()) { await add2.click().catch(() => {}); await page.waitForTimeout(6000); }
const r3 = await startRec(page, 'duplicate', OUT);
await r3.hold(1500);
const fr2 = await forgeFrame(page, 'text=Duplicate of').catch(() => null);
if (fr2) { const el = fr2.locator('text=Duplicate of').first(); await el.scrollIntoViewIfNeeded().catch(() => {}); p = await r3.box(el); if (p) await r3.move(p[0], p[1], 1200); }
await r3.hold(4500);
console.log('duplicate', dupKey, await r3.stop());
await page.close(); await browser.close().catch(() => {}); process.exit(0);
