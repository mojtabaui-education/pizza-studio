// The 9:16 clip: steps ?reel&capture frame by frame and pipes the pictures to ffmpeg.
// npm run reel                 -> reel/pizza-reel.mp4        (needs the dev server; BASE=... for another one)
// AT=0,3.5,8 npm run reel      -> shots/reel-0.png ...       only those seconds, no video
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const FPS = 30, LIMIT = 60, OUT = 'reel/pizza-reel.mp4';
const only = process.env.AT?.split(',').map((s) => [s, Math.round(+s * FPS)]);
const base = process.env.BASE || 'http://localhost:5190/';
mkdirSync('reel', { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
let ffmpeg, closed;
try {
  const page = await browser.newPage();
  const problems = [];
  page.on('console', (m) => { if (['error', 'warn', 'warning'].includes(m.type())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push('PAGEERROR ' + e.message));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await page.setViewport({ width: 432, height: 768, deviceScaleFactor: 2.5 }); // 1080x1920
  await page.goto(`${base}?reel&capture`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true && !!window.__app.reel', { timeout: 30000 });
  const picture = () => page.screenshot({ optimizeForSpeed: true, captureBeyondViewport: false });

  if (!only) {
    ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-',
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-profile:v', 'high',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', OUT], { stdio: ['pipe', 'inherit', 'inherit'] });
    closed = new Promise((ok) => { ffmpeg.on('close', ok); });
    ffmpeg.on('error', (e) => { console.error(`ffmpeg: ${e.message}`); process.exit(1); });
    ffmpeg.stdin.on('error', () => {}); // its own message says why it stopped
  }
  const marks = [];
  let n = 0, was = '';
  for (; n < LIMIT * FPS; n++) {
    const s = n === 0 ? await page.evaluate(() => ({ step: 'hook' }))
      : await page.evaluate((dt) => { const a = window.__app; a.frame(dt); return { step: a.order.step, done: a.reel.done, error: a.reel.error }; }, 1 / FPS);
    if (s.error) throw new Error(s.error);
    const step = s.step === 'done' && n < 5 * FPS ? 'hook' : s.step;
    if (step !== was) { marks.push(`${step} ${(n / FPS).toFixed(1)}`); was = step; }
    if (ffmpeg) {
      const png = await picture();
      await Promise.race([closed, new Promise((ok) => { ffmpeg.stdin.write(png, ok); })]);
    }
    else for (const [name, at] of only) if (at === n) writeFileSync(`shots/reel-${name}.png`, await picture());
    if (ffmpeg?.exitCode) throw new Error(`ffmpeg stopped with code ${ffmpeg.exitCode}`);
    if (s.done) { n++; break; }
  }
  if (n >= LIMIT * FPS) throw new Error(`the script did not end within ${LIMIT} s`);
  if (ffmpeg) {
    ffmpeg.stdin.end();
    const code = await closed;
    if (code) throw new Error(`ffmpeg stopped with code ${code}`);
    console.log(OUT);
  }
  console.log(`${(n / FPS).toFixed(1)} s, ${n} frames | ${marks.join(' | ')}`);
  console.log(problems.join('\n') || 'no console errors');
} finally {
  ffmpeg?.stdin.destroy();
  await browser.close();
}
