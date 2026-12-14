// Creates the "Report a street problem" portal group with the six street request types.
import { open } from './recorder.mjs';
const { browser, page } = await open('https://one-atlas-gzmr.atlassian.net/jira/servicedesk/projects/STREET/settings/portal-settings/portal-groups', { wait: 9000 });
await page.getByRole('button', { name: '포털 그룹 만들기' }).click();
await page.waitForTimeout(1500);
await page.keyboard.type('Report a street problem');
await page.keyboard.press('Enter');
await page.waitForTimeout(1200);
await page.getByText('요청 양식 추가').last().click();
await page.waitForTimeout(1500);
for (const name of ['Damage', 'Graffiti', 'Litter', 'Lighting', 'Seating & Shade', 'Other']) {
  await page.keyboard.press('Control+A'); await page.keyboard.press('Backspace');
  await page.keyboard.type(name);
  await page.waitForTimeout(1500);
  const opt = page.getByRole('option').filter({ hasText: new RegExp(`^${name}`) }).first();
  if (await opt.count()) { await opt.click(); console.log('added', name); } else console.log('missing', name);
  await page.waitForTimeout(1000);
  if (!(await page.getByRole('option').count())) {
    const add = page.getByText('요청 양식 추가').last();
    if (await add.count()) { await add.click(); await page.waitForTimeout(1200); }
  }
}
await page.keyboard.press('Escape');
await page.waitForTimeout(800);
await page.screenshot({ path: 'out/groups4.png' });
await page.getByRole('button', { name: '저장' }).last().click();
await page.waitForTimeout(4000);
await page.screenshot({ path: 'out/groups5.png' });
await page.close(); await browser.close().catch(() => {}); process.exit(0);
