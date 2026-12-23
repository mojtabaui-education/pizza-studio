// One or more screenshots.
// node tools/shot.mjs <name> "<query>" [width] [height] [waitMs] [js]      (BASE=... for another server)
import puppeteer from 'puppeteer-core';
const [name, query = '', w = '390', h = '844', wait = '600', js = ''] = process.argv.slice(2);
const base = process.env.BASE || 'http://localhost:5190/';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => { if (['error', 'warn', 'warning'].includes(m.type())) logs.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message));
await page.setViewport({ width: +w, height: +h, deviceScaleFactor: 2, isMobile: +w < 900, hasTouch: +w < 900 });
await page.goto(base + (query ? '?' + query : ''), { waitUntil: 'load' });
await page.waitForFunction('window.__ready === true', { timeout: 30000 }).catch(() => logs.push('TIMEOUT: __ready'));
if (js) logs.push('js -> ' + JSON.stringify(await page.evaluate(js)));
await new Promise((r) => setTimeout(r, +wait));
await page.screenshot({ path: `shots/${name}.png` });
console.log(name, logs.join('\n') || 'no console errors');
await browser.close();
