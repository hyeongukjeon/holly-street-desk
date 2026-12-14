// Records the app-written "Urban Patterns" Confluence page: author line, caveat, then a slow scroll.
import { open, startRec } from './recorder.mjs';
const OUT = 'C:/Users/Hyeonguk/Desktop/Hackathon/Codegeist-StreetDesk/video/out/rec';
const URL_ = 'https://one-atlas-gzmr.atlassian.net/wiki/spaces/HOLLY/pages/4718594/Urban+Patterns';
const { browser, page } = await open(URL_, { wait: 9000 });
for (let k = 0; k < 2; k++) {
  const pop = page.locator('div', { hasText: '추가 시작 방법' }).last();
  if (await pop.count()) { const x = page.getByRole('button', { name: /닫기|Close|Dismiss/ }).first(); if (await x.count()) await x.click().catch(() => {}); }
  await page.waitForTimeout(2500);
}
const r = await startRec(page, 'confluence', OUT);
await page.goto(URL_, { waitUntil: 'domcontentloaded' });
await page.getByText('Disorder spreads').first().waitFor({ timeout: 30000 });
await r.hold(1500);
await r.move(960, 300, 900); await r.hold(1400);
await r.move(1100, 425, 900); await r.hold(1600);      // caveat callout
await r.move(1000, 560, 700); await r.hold(800);
for (let k = 0; k < 90; k++) { await page.mouse.wheel(0, 14); await r.hold(33); }  // slow scroll
await r.hold(1200);
for (let k = 0; k < 120; k++) { await page.mouse.wheel(0, 18); await r.hold(33); }
await r.hold(2000);
console.log('confluence', await r.stop());
await page.close(); await browser.close().catch(() => {}); process.exit(0);
