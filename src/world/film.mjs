// Look at a motion: node src/world/film.mjs <out> "<setup js>" "0.1,0.3,..." [query] [w] [h]   -> shots/<out>.png, one strip.
// The setup runs once, then the clock is stepped to each moment. In it: world, run(sec), order.
import puppeteer from 'puppeteer-core';
const [out, setup = '', times = '0', query = '', w = '390', h = '844'] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] });
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => { if (['error', 'warn', 'warning'].includes(m.type())) logs.push(m.text()); });
page.on('pageerror', (e) => logs.push('PAGEERROR ' + e.stack));
// PATCH='file.js|old|new' changes a module on its way to this page only, to try an idea without touching the file
if (process.env.PATCH) {
  const [file, a, b] = process.env.PATCH.split('|');
  await page.setRequestInterception(true);
  page.on('request', async (r) => {
    if (!r.url().includes(file)) return r.continue();
    const text = await (await fetch(r.url())).text();
    if (!text.includes(a)) logs.push('PATCH did not match');
    return r.respond({ contentType: 'text/javascript', body: text.replace(a, b) });
  });
}
await page.setViewport({ width: +w, height: +h, deviceScaleFactor: +(process.env.DPR || 1) });
await page.goto('http://localhost:5190/world.html?' + query, { waitUntil: 'load' });
await page.waitForFunction('window.__ready === true', { timeout: 30000 }).catch(() => logs.push('TIMEOUT __ready'));
const shots = [];
try {
  await page.evaluate(`(() => { const { world, run, order } = window.__app; ${setup}; })()`);
  let t = 0;
  for (const at of times.split(',').map(Number)) {
    const s = await page.evaluate((d) => { if (d > 0) window.__app.run(d); else window.__app.world.render(true); return window.__app.world.stats(); }, at - t);
    t = at;
    shots.push([at, s, await page.screenshot({ encoding: 'base64' })]);
  }
} catch (e) { logs.push(String(e)); }
const sheet = await browser.newPage();
await sheet.setViewport({ width: 800, height: 600 });
await sheet.setContent(`<body style="margin:0;background:#222;display:inline-flex;gap:6px;padding:6px;font:12px sans-serif;color:#fff">${shots.map(([at, s, b]) => `<div>${at}s · ${s.calls} calls · ${Math.round(s.triangles / 1000)}k<br><img height=${process.env.H || 620} src="data:image/png;base64,${b}"></div>`).join('')}`);
await (await sheet.$('body')).screenshot({ path: `shots/${out}.png` });
await browser.close();
console.log(out, logs.join('\n') || 'no console errors');
