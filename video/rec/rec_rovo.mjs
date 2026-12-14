// Records asking the Holly agent in Rovo chat, over the Holly dashboard.
import { open, startRec } from './recorder.mjs';
const OUT = new URL('../out/rec', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const DESK = 'https://one-atlas-gzmr.atlassian.net/jira/servicedesk/projects/STREET/apps/c43220aa-51b4-4cd6-881e-170bdd98fccc/3ce677a1-0f79-4996-a05b-2ff428c4aac2';
const { browser, page } = await open(DESK, { wait: 12000 });
await page.getByRole('button', { name: /Rovo에게 질문하기|Ask Rovo/ }).first().click();
await page.waitForTimeout(4000);
// switch to the Holly agent: header "Rovo v" -> search box -> Holly
const header = page.getByTestId('agent-title-pressable');
await header.click();
await page.waitForTimeout(1500);
const search = page.locator('input[placeholder="에이전트 검색"]');
await search.click(); await search.fill('Holly');
await page.waitForTimeout(2500);
// the agent list sits in the same popup as the search box; walk up until it contains a Holly entry
let popup = search;
for (let up = 0; up < 8; up++) {
  popup = popup.locator('xpath=..');
  if (await popup.getByText('Holly', { exact: true }).count()) break;
}
const item = popup.getByText('Holly', { exact: true }).filter({ visible: true }).first();
console.log('holly in popup', await popup.getByText('Holly', { exact: true }).count());
await item.click();
await page.waitForTimeout(3000);
console.log('header now', (await page.getByTestId('agent-title-pressable').innerText()).trim());
await page.waitForTimeout(4000);
await page.screenshot({ path: '../out/rovo_ready.png' });

async function ask(name, q, waitMs) {
  const r = await startRec(page, name, OUT);
  await r.hold(800);
  const box = page.locator('[contenteditable="true"]').last();
  const p = await r.box(box); await r.click(p[0], p[1], 900);
  await r.type(q, 45);
  await r.hold(500);
  await page.keyboard.press('Enter');
  await r.hold(waitMs);
  console.log(name, await r.stop());
}
await ask('rovo_fix', 'What should crews fix first today?', 45000);
// new chat for the second question
await page.getByTestId('rovo-chat-header-new-chat-button').click().catch(() => {});
await page.waitForTimeout(2500);
await ask('rovo_after', 'Did the cleanup on block C-5 reduce reports?', 40000);
await page.close(); await browser.close().catch(() => {}); process.exit(0);
