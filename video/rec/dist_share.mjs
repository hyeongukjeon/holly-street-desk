// Turns on "Sharing with anyone" for the production app and picks Jira + Confluence for the install link.
import { chromium } from 'playwright';
const REPO = 'https://github.com/hyeongukjeon/holly-street-desk';
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const page = await browser.contexts()[0].newPage();
await page.setViewportSize({ width: 1920, height: 1080 });
await page.goto('https://developer.atlassian.com/console/myapps/c43220aa-51b4-4cd6-881e-170bdd98fccc/manage/distribution', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);
await page.getByRole('button', { name: 'Edit' }).first().click();
await page.waitForTimeout(3000);
await page.locator('input[name=distributionStatus][value=public]').check({ force: true });
await page.locator('input[name=vendorName]').fill('Hyeonguk Jeon (individual developer)');
await page.locator('input[name=supportUrl]').fill(`${REPO}/issues`);
await page.locator('input[name=privacyPolicyUrl]').fill(`${REPO}/blob/main/PRIVACY.md`);
await page.getByRole('button', { name: 'Save changes' }).click();
await page.waitForTimeout(7000);
let body = await page.locator('body').innerText();
console.log('after save:', body.split('\n').filter(l => /Sharing|error|required|이 입력/i.test(l)).slice(0, 6).join(' | '));
for (const v of ['jira', 'confluence']) {
  const cb = page.locator(`input[type=checkbox][value=${v}]`);
  const dis = await cb.isDisabled(), on = await cb.isChecked();
  console.log(v, 'disabled', dis, 'checked', on);
  if (!dis && !on) { await page.locator(`[data-testid="${v}-checkbox--checkbox-label"], label:has(input[value=${v}])`).first().click(); await page.waitForTimeout(3000); }
}
await page.waitForTimeout(4000);
body = await page.locator('body').innerText();
const m = body.match(/https:\/\/developer\.atlassian\.com\/console\/install\/\S+/);
console.log('link:', m ? m[0] : 'none');
await page.screenshot({ path: 'out/dist5.png', fullPage: true });
await page.close(); await browser.close().catch(() => {}); process.exit(0);
