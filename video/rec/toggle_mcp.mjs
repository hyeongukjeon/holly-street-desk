import { chromium } from 'playwright';
const [product = 'jira', action = 'Enable'] = process.argv.slice(2);
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const page = await browser.contexts()[0].newPage();
await page.setViewportSize({ width: 1920, height: 1080 });
await page.goto(`https://admin.atlassian.com/s/770eb0c7-fc96-4e9b-9178-c7602d383fa9/user-connected-apps/hMHrUvheFB9NlYeaCe8IvUbqDCtspN5B/details?product=${product}`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);
const b = page.getByText(`${action} tools`, { exact: true }).first();
if (!(await b.count())) { console.log('no button', action); } else {
  await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(1500);
  const d = page.locator('[role=dialog]');
  if (await d.count()) await d.getByRole('button', { name: action, exact: true }).click();
  await page.waitForTimeout(4000);
}
const st = await page.locator('body').innerText();
console.log(product, action, '->', (st.match(/Expose tools to MCP-compatible apps\s*(\S+)/) || [])[1]);
await page.close(); await browser.close().catch(()=>{}); process.exit(0);
