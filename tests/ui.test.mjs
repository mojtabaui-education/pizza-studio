// The interface in a real browser. Needs the dev server on :5190 (BASE=... for another address).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { NAME_DEFAULT, NAME_MAX, OPTIONS, PLAIN, STEPS } from '../src/data.js';

const BASE = process.env.BASE || 'http://localhost:5190/';
const SIZES = [[360, 640], [390, 844], [430, 932], [768, 1024], [1024, 768], [1440, 900], [844, 390], [667, 375]];
const SCREENS = ['dough', 'sauce', 'cheese', 'toppings', 'reveal', 'name', 'done'];
const FULL = 'toppings=pepperoni,mushroom,olive,pepper,basil';
const step = (id) => STEPS.find((s) => s.id === id);

let browser;
before(async () => {
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
  });
});
after(() => browser?.close());

/** Opens the app in capture mode: time moves only through run(), so nothing here depends on machine speed. */
async function open(t, query = '', { size = [390, 844], touch = size[0] < 900, init, live = false, media = [] } = {}) {
  const page = await browser.newPage();
  t.after(() => page.isClosed() || page.close());
  page.problems = [];
  page.on('console', (m) => { if (m.type() === 'error') page.problems.push(m.text()); });
  page.on('pageerror', (e) => page.problems.push(e.message));
  // no hot reload in the middle of a test when somebody saves a file
  await page.evaluateOnNewDocument(() => { window.WebSocket = class extends EventTarget { send() {} close() {} }; });
  if (init) await page.evaluateOnNewDocument(init);
  await page.setViewport({ width: size[0], height: size[1], deviceScaleFactor: 1, isMobile: touch, hasTouch: touch });
  if (media.length) await page.emulateMediaFeatures(media);
  await page.goto(`${BASE}?${query}${live ? '' : '&capture'}`);
  await page.waitForFunction('window.__ready === true', { timeout: 30000 });
  if (!live) await run(page, 1);
  return page;
}
const run = (page, sec) => page.evaluate(async (s) => {
  for (let t = 0; t < s; t += 1 / 30) { window.__app.frame(1 / 30); await Promise.resolve(); }
  await new Promise((r) => setTimeout(r)); // let promise chains settle
  for (let i = 0; i < 3; i += 1) window.__app.frame(1 / 30);
}, sec);
const at = (page) => page.evaluate(() => window.__app.order.step);
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.trim());
const choose = (page, id) => page.tap(`.option:has(input[value="${id}"])`);
const checked = (page) => page.$$eval('.option input:checked', (all) => all.map((i) => i.value));
const go = async (page, sec = 1.2) => { await page.tap('#cta'); await run(page, sec); };
const until = async (page, id, max = 12) => {
  for (let s = 0; s < max && (await at(page)) !== id; s += 0.5) await run(page, 0.5);
  await run(page, 1);
  assert.equal(await at(page), id);
};

/** Filled cobalt things that can be seen and pressed. */
const primaries = (page) => page.evaluate(() => [...document.querySelectorAll('button, a, input, label')].filter((e) => {
  if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.closest('[inert]')) return false;
  return e.id === 'cta' || getComputedStyle(e).backgroundColor === 'rgb(37, 70, 200)';
}).map((e) => e.id));

test('the whole path by tapping, with one primary button on every screen', async (t) => {
  const page = await open(t);
  const only = async () => assert.deepEqual(await primaries(page), ['cta']);

  for (const [kind, id, nextTitle] of [['dough', 'thin', 'sauce'], ['sauce', 'alfredo', 'cheese'], ['cheese', 'four', 'toppings']]) {
    assert.equal(await text(page, '#title'), step(kind).title);
    assert.equal(await text(page, '#cta'), step(kind).locked);
    await only();
    await choose(page, id);
    assert.deepEqual(await checked(page), [id]);
    assert.equal(await text(page, '#cta'), step(kind).cta);
    await only();
    await go(page);
    assert.equal(await text(page, '#title'), step(nextTitle).title);
  }
  await choose(page, 'basil');
  await choose(page, 'olive');
  await choose(page, 'basil');
  assert.deepEqual(await checked(page), ['olive']);
  assert.equal(await text(page, '#cta'), step('toppings').cta);
  await only();

  await go(page, 1);
  assert.equal(await at(page), 'bake');
  assert.deepEqual(await primaries(page), []);
  assert.equal(await text(page, '#wait'), step('bake').title);
  assert.equal(await page.$eval('#desk', (e) => getComputedStyle(e).visibility), 'hidden');
  await until(page, 'name');

  assert.equal(await page.$eval('#name', (e) => e.value), NAME_DEFAULT);
  await only();
  await go(page, 1);
  await run(page, 4);
  assert.equal(await at(page), 'done');
  assert.equal(await text(page, '#title'), step('done').title);
  assert.equal(await text(page, '.summary h2'), NAME_DEFAULT);
  assert.deepEqual(await page.$$eval('.summary dd', (all) => all.map((e) => e.textContent)), ['نازک', 'آلفردو', 'چهار پنیر', 'زیتون']);
  await only();
  assert.deepEqual(page.problems, []);
});

test('a locked button does nothing', async (t) => {
  for (const id of ['dough', 'sauce', 'cheese']) {
    const page = await open(t, `demo=${id}`);
    assert.equal(await page.$eval('#cta', (e) => e.getAttribute('aria-disabled')), 'true');
    await go(page);
    await page.focus('#cta');
    await page.keyboard.press('Enter');
    await run(page, 0.5);
    assert.equal(await at(page), id);
    assert.equal(await text(page, '#cta'), step(id).locked);
  }
});

test('back keeps every choice, also the later ones', async (t) => {
  const page = await open(t, 'demo=toppings&dough=stuffed&sauce=alfredo&cheese=four&toppings=basil,pepper');
  for (const [id, want] of [['cheese', ['four']], ['sauce', ['alfredo']], ['dough', ['stuffed']]]) {
    await page.tap('#back');
    await run(page, 1);
    assert.equal(await at(page), id);
    assert.deepEqual(await checked(page), want);
  }
  assert.equal(await page.$eval('#back', (e) => e.hidden), true);
  await choose(page, 'thin');
  await go(page); await go(page); await go(page);
  assert.equal(await at(page), 'toppings');
  assert.deepEqual((await checked(page)).sort(), ['basil', 'pepper']);
});

test('skip ends the bake early', async (t) => {
  const page = await open(t, 'demo=toppings');
  await go(page, 1);
  await page.tap('#skip');
  await run(page, 1.5);
  assert.equal(await at(page), 'name');
  assert.deepEqual(await primaries(page), ['cta']);
});

test('the reveal address leads on to the name', async (t) => {
  const page = await open(t, 'demo=reveal');
  await page.tap('#skip');
  await run(page, 1.5);
  assert.equal(await at(page), 'name');
});

test('a double tap on the bake button does not skip the bake', async (t) => {
  const page = await open(t, 'demo=toppings');
  await page.tap('#cta');
  await run(page, 0.1);
  await page.touchscreen.tap(195, 800);
  await run(page, 1.5);
  assert.equal(await at(page), 'bake');
});

test('the name is limited, cleaned and falls back to the suggestion', async (t) => {
  const page = await open(t, 'demo=name');
  const value = () => page.$eval('#name', (e) => e.value);
  const name = () => page.evaluate(() => window.__app.order.name);
  await page.focus('#name'); // selects the suggestion, so typing replaces it
  await page.keyboard.type('الف'.repeat(12));
  assert.equal((await value()).length, NAME_MAX);
  assert.equal(await name(), await value());
  await page.$eval('#name', (e) => { e.value = ''; e.dispatchEvent(new Event('input')); });
  assert.equal(await name(), NAME_DEFAULT);
  await page.keyboard.type('شب  جمعه ');
  assert.equal(await value(), 'شب جمعه ');
  assert.equal(await name(), 'شب جمعه');
  await page.$eval('#name', (e) => { e.value = 'الف\u202eب'; e.dispatchEvent(new Event('input')); });
  assert.equal(await name(), 'الفب');
  await page.$eval('#name', (e) => { e.value = '   '; e.dispatchEvent(new Event('input')); });
  await go(page, 5);
  assert.equal(await text(page, '.summary h2'), NAME_DEFAULT);
});

test('starting over clears everything', async (t) => {
  const page = await open(t, `demo=done&${FULL}&name=تست`);
  await go(page, 2);
  const o = await page.evaluate(() => { const { step: s, dough, sauce, cheese, toppings, name } = window.__app.order; return { s, dough, sauce, cheese, toppings, name }; });
  assert.deepEqual(o, { s: 'dough', dough: null, sauce: null, cheese: null, toppings: [], name: NAME_DEFAULT });
  assert.deepEqual(await checked(page), []);
  assert.equal(await text(page, '#cta'), step('dough').locked);
});

test('no toppings reads as plain', async (t) => {
  const page = await open(t, 'demo=done&toppings=');
  assert.equal(await text(page, '.summary .toppings dd'), PLAIN);
});

test('nothing overflows or overlaps, targets are big enough, at every size', async (t) => {
  for (const size of SIZES) {
    for (const screen of SCREENS) {
      const page = await open(t, `demo=${screen}&${FULL}&name=${encodeURIComponent('ممممممممممممممممممم')}`, { size });
      const bad = await page.evaluate(() => {
        const out = [];
        const seen = (e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest('.sr');
        const box = (e) => e.getBoundingClientRect();
        const name = (e) => e.id || `${e.className} ${e.textContent.trim()}`;
        if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) out.push('page scrolls');
        for (const i of document.querySelectorAll('.crop')) if (getComputedStyle(i).overflow !== 'hidden' || box(i).bottom > box(i.parentElement).bottom + 0.5 || box(i).right > box(i.parentElement).right + 0.5) out.push('a picture leaves its tile');
        const all = [...document.querySelectorAll('#ui button, #title, #count, #progress, .option, .label, .name, .summary h2, .summary dt, .summary dd, #wait')].filter(seen);
        for (const e of all) {
          const r = box(e);
          if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(`${name(e)} leaves the screen`);
          if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(`${name(e)} text is cut`);
        }
        for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) {
          if (a.contains(b) || b.contains(a)) continue;
          const p = box(a), q = box(b);
          if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) out.push(`${name(a)} overlaps ${name(b)}`);
        }
        for (const e of [...document.querySelectorAll('#ui button, .option, .name input')].filter(seen)) {
          const r = box(e);
          if (r.width < 44 || r.height < (e.id === 'cta' ? 52 : 44)) out.push(`${name(e)} is too small: ${r.width}x${r.height}`);
        }
        return out;
      });
      assert.deepEqual(bad, [], `${size.join('x')} ${screen}`);
      assert.deepEqual(page.problems, [], `${size.join('x')} ${screen}`);
      await page.close();
    }
  }
});

test('the scene gets the free part of the screen', async (t) => {
  for (const size of SIZES) {
    const page = await open(t, 'demo=toppings', { size });
    const { r, panel, W, H } = await page.evaluate(() => {
      const b = document.getElementById(document.documentElement.dataset.layout === 'side' ? 'desk' : 'panel').getBoundingClientRect();
      return { r: window.__app.world.stage.view.rect, panel: { x: b.x, y: b.y }, W: innerWidth, H: innerHeight };
    });
    if (W > H) assert.ok(r.x === 0 && Math.abs(r.x + r.w - panel.x) < 1, `${size}: ${JSON.stringify({ r, panel })}`);
    else {
      assert.ok(r.y + r.h <= panel.y, `${size}: ${JSON.stringify({ r, panel })}`);
      assert.ok(panel.y >= H * 0.64, `${size}: the panel starts at ${panel.y}`);
    }
    await page.close();
  }
});

test('with the keyboard open, field, button and scene all stay above it', async (t) => {
  const page = await open(t, 'demo=name', {
    init: () => {
      const vv = Object.assign(new EventTarget(), { height: 844, width: 390, scale: 1, offsetTop: 0, offsetLeft: 0 });
      Object.defineProperty(window, 'visualViewport', { value: vv });
    },
  });
  await page.focus('#name');
  await page.evaluate(() => { visualViewport.height = 504; visualViewport.offsetTop = 40; visualViewport.dispatchEvent(new Event('resize')); });
  await run(page, 1);
  const m = await page.evaluate(() => ({
    cta: document.getElementById('cta').getBoundingClientRect().bottom, field: document.getElementById('name').getBoundingClientRect().top,
    top: document.getElementById('top').getBoundingClientRect().top, r: window.__app.world.stage.view.rect,
  }));
  assert.ok(m.cta <= 544 && m.top >= 40, JSON.stringify(m));
  assert.ok(m.r.y + m.r.h <= m.field && m.r.h >= 200 && m.r.y + m.r.h / 2 < 422, JSON.stringify(m));
});

test('Persian page: direction, digits, font, progress from the right, back points right', async (t) => {
  const page = await open(t, 'demo=sauce');
  const m = await page.evaluate(async () => ({
    dir: document.documentElement.dir, lang: document.documentElement.lang, css: getComputedStyle(document.body).direction,
    count: document.getElementById('count').textContent, latin: /[0-9]/.test(document.body.innerText),
    bars: [...document.querySelectorAll('#progress b')].map((b) => [Math.round(b.parentElement.getBoundingClientRect().x), b.getBoundingClientRect().width > 1]),
    back: document.getElementById('back').getBoundingClientRect().x > innerWidth / 2,
    font: document.fonts.check('500 16px "Yekan Bakh"', 'پ'),
    remote: performance.getEntriesByType('resource').map((r) => new URL(r.name)).filter((u) => u.protocol.startsWith('http') && u.host !== location.host).length,
  }));
  assert.equal(m.dir, 'rtl'); assert.equal(m.css, 'rtl'); assert.equal(m.lang, 'fa');
  assert.equal(m.count, '۲ از ۵');
  assert.equal(m.latin, false);
  assert.ok(m.bars[0][0] > m.bars[4][0], 'the first bar is the rightmost');
  assert.deepEqual(m.bars.map((b) => b[1]), [true, true, false, false, false]);
  assert.ok(m.back); assert.ok(m.font); assert.equal(m.remote, 0);
});

test('the whole path with the keyboard only', async (t) => {
  const page = await open(t, '', { size: [1440, 900] });
  const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); await run(page, 1.2); };
  const active = () => page.evaluate(() => document.activeElement.id || document.activeElement.value);
  await press('Tab', 'Space');
  assert.deepEqual(await checked(page), ['classic']);
  await press('ArrowLeft'); // the radio to the left is the next one in RTL
  assert.deepEqual(await checked(page), ['thin']);
  await press('Tab');
  assert.equal(await active(), 'cta');
  await press('Enter');
  assert.equal(await at(page), 'sauce');
  assert.equal(await active(), 'title');
  assert.ok((await text(page, '#live')).startsWith('قدم ۲ از ۵'));
  await press('Tab', 'Space', 'Enter');
  assert.equal(await at(page), 'cheese');
  await press('Tab', 'Space', 'Enter');
  assert.equal(await at(page), 'toppings');
  await press('Tab', 'Space', 'Tab', 'Space');
  assert.equal((await checked(page)).length, 2);
  await press('Enter');
  assert.equal(await at(page), 'bake');
  assert.equal(await active(), 'skip');
  await press('Enter');
  assert.equal(await at(page), 'name');
});

test('option groups say what they are', async (t) => {
  for (const kind of Object.keys(OPTIONS)) {
    const page = await open(t, `demo=${kind}`);
    const tree = await page.accessibility.snapshot({ interestingOnly: false });
    const found = [];
    const walk = (n) => { if (['radio', 'checkbox'].includes(n.role)) found.push([n.role, n.name]); (n.children ?? []).forEach(walk); };
    walk(tree);
    const role = kind === 'toppings' ? 'checkbox' : 'radio';
    assert.deepEqual(found, OPTIONS[kind].map((o) => [role, o.label]));
  }
});

test('text has at least 4.5:1 against its own background', async (t) => {
  const page = await open(t, 'demo=dough');
  const low = [];
  for (const id of ['dough', 'toppings', 'reveal', 'name', 'done']) {
    await page.goto(`${BASE}?demo=${id}&capture`);
    await page.waitForFunction('window.__ready === true');
    await run(page, 1);
    low.push(...await page.evaluate((screen) => {
      const rgb = (c) => c.match(/[\d.]+/g).map(Number);
      const lum = (c) => rgb(c).slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const solid = (e) => { for (let n = e; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if ((rgb(c)[3] ?? 1) === 1) return c; } return null; };
      return [...document.querySelectorAll('#ui *')].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true })
        && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).flatMap((e) => {
        const [a, b] = [lum(getComputedStyle(e).color), lum(solid(e))].sort((x, y) => y - x);
        const k = (a + 0.05) / (b + 0.05);
        return k < 4.5 ? [`${screen} ${e.textContent}: ${k.toFixed(2)}`] : [];
      });
    }, id));
  }
  assert.deepEqual(low, []);
});

test('reduced motion: steps change without sliding, and the path still works', async (t) => {
  const page = await open(t, 'demo=toppings', { media: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.tap('#back');
  await run(page, 0.05);
  assert.deepEqual(await page.$eval('#body', (e) => [e.style.opacity, e.style.transform]), ['1', '']);
  await go(page);
  await go(page, 0.5);
  await until(page, 'name');
});

test('no WebGL: a short message instead of a blank page', async (t) => {
  const page = await open(t, '', { live: true, init: () => { HTMLCanvasElement.prototype.getContext = () => null; } });
  assert.match(await text(page, '.no-webgl'), /مرورگر/);
  assert.deepEqual(page.problems, []);
});

test('live loop: one frame request at a time, and dragging the scene does not scroll or select', async (t) => {
  const page = await open(t, 'demo=toppings', { live: true, touch: false, size: [390, 844], init: () => {
    const raf = window.requestAnimationFrame.bind(window);
    window.__raf = 0;
    window.requestAnimationFrame = (fn) => raf((now) => { window.__raf += 1; fn(now); });
  } });
  const turn = () => page.evaluate(() => window.__app.world.stage.turntable.rotation.y);
  const perFrame = await page.evaluate(() => new Promise((done) => {
    const start = window.__raf; let n = 0;
    const probe = () => { n += 1; if (n < 20) requestAnimationFrame(probe); else done((window.__raf - start) / n); };
    requestAnimationFrame(probe);
  }));
  assert.ok(perFrame <= 2.2, `callbacks per frame, the probe included: ${perFrame}`);
  const before_ = await turn();
  await page.mouse.move(120, 400); await page.mouse.down(); await page.mouse.move(280, 430, { steps: 8 }); await page.mouse.up();
  await new Promise((r) => setTimeout(r, 200));
  assert.notEqual(await turn(), before_, 'the pizza turned');
  assert.equal(await page.evaluate(() => getSelection().toString() + scrollX + scrollY), '00');
});
