import { chromium } from 'playwright';
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const ctx = browser.contexts()[0];
const pages = ctx.pages();
console.log('pages', pages.map((p) => p.url().slice(0, 80)));
const page = await ctx.newPage();
await page.goto('https://one-atlas-gzmr.atlassian.net/jira/servicedesk/projects/STREET', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(10000);
console.log(page.url().includes('id.atlassian.com') ? 'NOT_SIGNED_IN' : 'SIGNED_IN', page.url().slice(0, 80));
await page.close();
await browser.close().catch(() => {}); // disconnects only; the user's window stays open
