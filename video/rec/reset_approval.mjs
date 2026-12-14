import { open, forgeFrame } from './recorder.mjs';
const ADMIN = 'https://one-atlas-gzmr.atlassian.net/jira/settings/apps/c43220aa-51b4-4cd6-881e-170bdd98fccc/3ce677a1-0f79-4996-a05b-2ff428c4aac2';
const { browser, page } = await open(ADMIN, { wait: 9000 });
const f = await forgeFrame(page, 'text=Reset this week');
await f.getByText("Reset this week's fix-order approval (demo)").click();
await page.waitForTimeout(4000);
console.log('approval reset');
await page.close(); await browser.close().catch(() => {}); process.exit(0);
