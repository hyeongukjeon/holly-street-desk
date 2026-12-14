// Usage: node shot.mjs <url> <out.png> [waitMs] — screenshots a page in the signed-in recording Chrome.
import { chromium } from 'playwright';
const [url, out = 'out/shot.png', wait = '12000'] = process.argv.slice(2);
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const ctx = browser.contexts()[0];
const page = await ctx.newPage();
await page.setViewportSize({ width: 1920, height: 1080 });
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(+wait);
await page.screenshot({ path: out });
console.log('saved', out, page.url().slice(0, 100));
await page.close();
await browser.close().catch(() => {});
process.exit(0);
