// Records the Holly dashboard: scan intro + block detail, pattern radar, approval.
import { open, startRec, forgeFrame } from './recorder.mjs';
const OUT = new URL('../out/rec', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const SITE = 'https://one-atlas-gzmr.atlassian.net';
const DESK = `${SITE}/jira/servicedesk/projects/STREET/apps/c43220aa-51b4-4cd6-881e-170bdd98fccc/3ce677a1-0f79-4996-a05b-2ff428c4aac2`;
const ADMIN = `${SITE}/jira/settings/apps/c43220aa-51b4-4cd6-881e-170bdd98fccc/3ce677a1-0f79-4996-a05b-2ff428c4aac2`;

const { browser, page } = await open(ADMIN, { wait: 9000 });
// demo reset so the approval can be shown again
try {
  const f = await forgeFrame(page, 'text=Reset this week');
  await f.getByText("Reset this week's fix-order approval (demo)").click();
  await page.waitForTimeout(3000);
  console.log('approval reset');
} catch (e) { console.log('reset skipped', e.message); }

// --- take 1: load with the scan, pick C-3, colour by pattern risk ---
const r1 = await startRec(page, 'dash_intro', OUT);
await page.goto(DESK, { waitUntil: 'domcontentloaded' });
const f = await forgeFrame(page, '#map');
await f.locator('.m-block').first().waitFor({ timeout: 30000 });
await r1.hold(3500);
const li = f.locator('#fix li').nth(1);
let p = await r1.box(li); await r1.click(p[0], p[1], 900); await r1.hold(2600);
p = await r1.box(f.locator('.modes button[data-mode="risk"]')); await r1.click(p[0], p[1], 800); await r1.hold(2400);
p = await r1.box(f.locator('.modes button[data-mode="trend"]')); await r1.click(p[0], p[1], 600); await r1.hold(1800);
p = await r1.box(f.locator('.modes button[data-mode="open"]')); await r1.click(p[0], p[1], 600); await r1.hold(1200);
console.log('dash_intro', await r1.stop());

// --- take 2: switch one item off and approve ---
const r2 = await startRec(page, 'dash_approve', OUT);
await r2.hold(800);
const sw = f.locator('#fix li').nth(5).locator('.switch');
p = await r2.box(sw); await r2.click(p[0], p[1], 900); await r2.hold(1400);
p = await r2.box(f.locator('#approve')); await r2.click(p[0], p[1], 900);
for (let i = 0; i < 40; i++) { await r2.hold(1000); if (await f.locator('.route').count()) break; }
await r2.hold(3000);
console.log('dash_approve', await r2.stop());

// --- take 3: pattern radar ---
const r3 = await startRec(page, 'dash_patterns', OUT);
await r3.hold(600);
p = await r3.box(f.locator('.seg button[data-view="patterns"]')); await r3.click(p[0], p[1], 900);
await r3.hold(3500);
await r3.move(700, 520, 1200); await r3.hold(1500);
await r3.move(1500, 760, 1400); await r3.hold(2500);
console.log('dash_patterns', await r3.stop());

await page.close();
await browser.close().catch(() => {});
process.exit(0);
