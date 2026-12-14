// Re-records the triage and duplicate takes with the Holly issue panel open.
import { open, startRec, forgeFrame } from './recorder.mjs';
const OUT = new URL('../out/rec', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const SITE = 'https://one-atlas-gzmr.atlassian.net';
const [KEY, DUP] = process.argv.slice(2);
const { browser, page } = await open(`${SITE}/jira/servicedesk/projects/STREET/queues/issue/${KEY}`, { wait: 9000 });
async function openPanel() {
  const b = page.locator('button[aria-label="Holly Street Desk"]').first();
  if (await b.count()) { await b.click(); await page.waitForTimeout(7000); }
}
async function take(name, needle, key) {
  if (key !== KEY) { await page.goto(`${SITE}/jira/servicedesk/projects/STREET/queues/issue/${key}`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(9000); }
  await openPanel();
  const fr = await forgeFrame(page, `text=${needle}`).catch(() => null);
  const r = await startRec(page, name, OUT);
  await r.hold(1200);
  if (fr) {
    const el = fr.locator(`text=${needle}`).first();
    await el.scrollIntoViewIfNeeded().catch(() => {});
    await r.hold(900);
    const p = await r.box(el); if (p) await r.move(p[0] + 140, p[1] - 30, 1300);
  } else console.log('panel text not found', needle);
  await r.hold(4500);
  console.log(name, await r.stop());
}
await take('triage', 'Found by', KEY);
await take('duplicate', 'Duplicate of', DUP);
await page.close(); await browser.close().catch(() => {}); process.exit(0);
