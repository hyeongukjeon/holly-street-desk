import { chromium } from 'playwright';
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const page = await browser.contexts()[0].newPage();
await page.goto('https://developer.atlassian.com/console/myapps/c43220aa-51b4-4cd6-881e-170bdd98fccc/manage/distribution', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);
const vals = await page.$$eval('input', els => els.map(e => e.value).filter(v => v.includes('/console/install/')));
console.log(vals.join('\n'));
await page.close(); await browser.close().catch(() => {}); process.exit(0);
