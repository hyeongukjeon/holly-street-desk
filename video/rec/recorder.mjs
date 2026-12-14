// Screen recorder for the signed-in Chrome (remote debugging on :9333).
// Frames come from CDP Page.startScreencast (JPEG + timestamps) and are assembled into a constant-fps MP4.
// The mouse path is logged so the film can draw a smooth cursor and punch-in zooms in post.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const W = 1920, H = 1080;
export async function open(url, { wait = 8000 } = {}) {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
  const ctx = browser.contexts()[0];
  const page = await ctx.newPage();
  await page.setViewportSize({ width: W, height: H });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(wait);
  // decline non-essential cookies if the banner shows
  const btn = page.getByRole('button', { name: /필수 쿠키만|Only necessary|Reject/ });
  if (await btn.count()) await btn.first().click().catch(() => {});
  return { browser, page };
}

export async function startRec(page, name, outDir) {
  const dir = path.join(outDir, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.join(dir, 'frames'), { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  const mouse = [];
  let mx = W / 2, my = H / 2;
  cdp.on('Page.screencastFrame', async (f) => {
    const i = frames.length;
    writeFileSync(path.join(dir, 'frames', `${String(i).padStart(5, '0')}.jpg`), Buffer.from(f.data, 'base64'));
    frames.push(f.metadata.timestamp);
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  const t0 = Date.now() / 1000;
  const log = (x, y, click = false) => mouse.push([+(Date.now() / 1000 - t0).toFixed(3), Math.round(x), Math.round(y), click ? 1 : 0]);
  log(mx, my);
  // a tiny repaint ticker so static screens still produce frames
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0.01;z-index:2147483647;pointer-events:none';
    document.body.appendChild(d);
    let k = 0; setInterval(() => { d.style.background = k++ % 2 ? '#000' : '#010101'; }, 33);
  });
  const api = {
    page,
    async move(x, y, ms = 700) {
      const steps = Math.max(Math.round(ms / 16), 2);
      const sx = mx, sy = my;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        mx = sx + (x - sx) * e; my = sy + (y - sy) * e;
        await page.mouse.move(mx, my);
        log(mx, my);
        await page.waitForTimeout(16);
      }
    },
    async click(x, y, ms = 700) {
      await api.move(x, y, ms);
      await page.waitForTimeout(120);
      log(x, y, true);
      await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up();
    },
    async type(text, perChar = 55) {
      for (const ch of text) { await page.keyboard.type(ch); await page.waitForTimeout(perChar + Math.random() * 40); }
    },
    async hold(ms) { const end = Date.now() + ms; while (Date.now() < end) { log(mx, my); await page.waitForTimeout(100); } },
    async box(locator) { const b = await locator.boundingBox(); return b ? [b.x + b.width / 2, b.y + b.height / 2] : null; },
    async stop(fps = 30) {
      await page.waitForTimeout(400);
      await cdp.send('Page.stopScreencast').catch(() => {});
      await page.waitForTimeout(300);
      // concat demuxer with real frame durations -> constant fps
      const lines = [];
      for (let i = 0; i < frames.length; i++) {
        const dur = i + 1 < frames.length ? Math.max(frames[i + 1] - frames[i], 0.001) : 0.5;
        lines.push(`file 'frames/${String(i).padStart(5, '0')}.jpg'`, `duration ${dur.toFixed(4)}`);
      }
      lines.push(`file 'frames/${String(frames.length - 1).padStart(5, '0')}.jpg'`);
      writeFileSync(path.join(dir, 'list.txt'), lines.join('\n'));
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'list.txt', '-vf', `fps=${fps},scale=${W}:${H}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-crf', '15', '-preset', 'slow', `${name}.mp4`], { cwd: dir });
      const offset = frames.length ? frames[0] - t0 : 0;
      writeFileSync(path.join(dir, 'mouse.json'), JSON.stringify({ offset: +offset.toFixed(3), points: mouse }));
      return { frames: frames.length, seconds: frames.length ? frames.at(-1) - frames[0] : 0 };
    },
  };
  return api;
}

export function forgeFrame(page, needle) {
  // Forge Custom UI / UI Kit run in iframes; find the one that contains a selector
  return (async () => {
    for (let i = 0; i < 40; i++) {
      for (const f of page.frames()) {
        if (await f.locator(needle).count().catch(() => 0)) return f;
      }
      await page.waitForTimeout(500);
    }
    throw new Error(`no frame with ${needle}`);
  })();
}
