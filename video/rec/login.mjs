// Opens a visible browser with a dedicated profile so the user can sign in to the demo site once.
// The recorder reuses this profile (video/.auth-profile, git-ignored). Close the window when done.
import { chromium } from 'playwright';
const ctx = await chromium.launchPersistentContext(new URL('./.auth-profile', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'), {
  headless: false,
  channel: undefined,
  viewport: { width: 1600, height: 900 },
  args: ['--window-size=1640,1000'],
});
const page = ctx.pages()[0] || (await ctx.newPage());
await page.goto('https://one-atlas-gzmr.atlassian.net/jira/servicedesk/projects/STREET');
console.log('Browser open. Waiting for sign-in (up to 30 min)...');
const deadline = Date.now() + 30 * 60 * 1000;
while (Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 3000));
  if (!ctx.pages().length) break;
  const url = ctx.pages()[0].url();
  if (/atlassian\.net\/jira\/servicedesk\/projects\/STREET/.test(url) && !/login/.test(url)) {
    const ok = await ctx.pages()[0].locator('text=Holly Street Desk').first().isVisible().catch(() => false);
    if (ok) { console.log('SIGNED_IN'); await new Promise((r) => setTimeout(r, 4000)); break; }
  }
}
await ctx.close().catch(() => {});
