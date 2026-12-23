// The world in a real browser, on world.html. Needs the dev server (or BASE=...).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { clear, evenness, layoutSeats } from '../src/world/seats.js';
import { OPTIONS } from '../src/data.js';

const BASE = process.env.BASE || 'http://localhost:5190/';
const ALL = 'pepperoni,mushroom,olive,pepper,basil';
let browser;
before(async () => {
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
  });
});
after(() => browser?.close());

/** Opens the page, gives it the helpers below, and fails the test on any page error. */
async function open(query, { w = 390, h = 844 } = {}) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(`${BASE}world.html?still&${query}`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 60000 });
  await page.evaluate(() => {
    const { world, run } = window.__app;
    const round = (n) => { const v = Math.round(n * 1e4) / 1e4; return v === 0 ? 0 : v; };
    window.T = {
      settle(max = 12) { let t = 0; while (t < max) { run(0.25, 1 / 60); t += 0.25; if (!world.peek().busy) return t; } return -1; },
      meshes() { let n = 0; for (const s of [world.stage.main, world.stage.bg]) s.traverse((o) => { if (o.isMesh || o.isSprite) n++; }); return n; },
      /** Everything that decides the picture, as plain numbers. */
      snapshot() {
        const out = [];
        const color = (c) => (c?.isColor ? c.toArray().map(round) : null);
        world.stage.main.updateMatrixWorld(true); world.stage.bg.updateMatrixWorld(true);
        for (const [name, scene] of [['main', world.stage.main], ['bg', world.stage.bg]]) {
          out.push([name, color(scene.background), round(scene.environmentIntensity)]);
          const walk = (o, seen) => {
            if (!o.visible) return;
            if (o.isMesh || o.isSprite || o.isLight) {
              const mats = [o.material ?? []].flat();
              out.push([name, o.type, o.name, o.matrixWorld.elements.map(round), o.isInstancedMesh ? [...o.instanceMatrix.array].map(round) : null,
                mats.map((m) => [color(m.color), round(m.opacity), round(m.emissiveIntensity ?? 0), round(m.roughness ?? 0),
                  Object.values(m.uniforms ?? {}).map((u) => (typeof u.value === 'number' ? round(u.value) : null))]),
                o.morphTargetInfluences?.map(round) ?? null, round(o.intensity ?? 0), color(o.color)]);
            }
            for (const c of o.children) walk(c, seen);
          };
          walk(scene);
        }
        const by = (a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
        // setters that live in shaders leave no trace in the scene graph, so the picture itself is compared too
        world.render(true);
        const small = document.createElement('canvas'); small.width = 98; small.height = 211;
        const g = small.getContext('2d', { willReadFrequently: true });
        g.drawImage(world.stage.renderer.domElement, 0, 0, 98, 211);
        const pixels = [...g.getImageData(0, 0, 98, 211).data];
        return JSON.stringify({ pixels, eye: Object.values(world.peek().eye).map(round), cam: world.stage.camera.matrixWorld.elements.map(round), out: out.sort(by) });
      },
      agrees(want) {
        const p = world.peek();
        const set = (a) => [...a].sort().join();
        return p.shown.dough === want.dough && p.shown.sauce === want.sauce && p.shown.cheese === want.cheese && set(p.shown.toppings) === set(want.toppings)
          && p.want.dough === want.dough && p.want.sauce === want.sauce && p.want.cheese === want.cheese && set(p.want.toppings) === set(want.toppings);
      },
    };
  });
  return { page, errors, js: (fn, ...a) => page.evaluate(fn, ...a), done: async () => { await page.close(); assert.deepEqual(errors, []); } };
}
const samePicture = (a, b, what) => {
  if (a === b) return;
  const [x, y] = [JSON.parse(a), JSON.parse(b)];
  const off = x.pixels.reduce((n, v, i) => n + (Math.abs(v - y.pixels[i]) > 4 ? 1 : 0), 0);
  if (JSON.stringify([x.out, x.eye, x.cam]) === JSON.stringify([y.out, y.eye, y.cam])) { assert.ok(off < 8, `${what}: same numbers, ${off} samples of the picture differ`); return; }
  const diff = x.out.map((v, i) => [JSON.stringify(v), JSON.stringify(y.out[i])]).find(([p, q]) => p !== q);
  assert.fail(`${what}: ${x.out.length} vs ${y.out.length} objects; eye ${x.eye} vs ${y.eye}\n${diff?.[0]?.slice(0, 700)}\n${diff?.[1]?.slice(0, 700)}`);
};

test('seats: pure layout holds for other piece sizes too', () => {
  for (const [k, R] of [[1, 1.4], [1.3, 1.3], [0.8, 1.6]]) {
    const sizes = { pepperoni: 0.23 * k, mushroom: 0.2 * k, olive: 0.145 * k, pepper: 0.2 * k, basil: 0.2 * k };
    const seats = layoutSeats(sizes, R);
    assert.ok(clear(Object.values(seats).flat(), R));
    assert.deepEqual(layoutSeats(sizes, R), seats, 'same seats on every load');
  }
});

test('seats: inside the sauce, never touching, spread out, for every dough and every subset', async () => {
  const p = await open(`demo=toppings&toppings=${ALL}`);
  for (const { id } of OPTIONS.dough) {
    const { kinds, inner } = await p.js((dough) => {
      const { world } = window.__app;
      world.set('dough', dough); window.T.settle();
      const kinds = {};
      for (const [id, { mesh }] of Object.entries(world.pizza.pieces)) {
        const size = world.models.toppings[id].size, a = mesh.instanceMatrix.array;
        kinds[id] = Array.from({ length: mesh.count }, (_, i) => ({ x: a[i * 16 + 12], z: a[i * 16 + 14], size: size * Math.hypot(a[i * 16], a[i * 16 + 1], a[i * 16 + 2]) }));
      }
      return { kinds, inner: world.models.dough[dough].inner };
    }, id);
    const names = Object.keys(kinds);
    assert.equal(names.length, 5);
    for (let mask = 1; mask < 32; mask++) {
      const some = names.filter((_, i) => mask & (1 << i)).flatMap((k) => kinds[k]);
      for (const a of some) assert.ok(Math.hypot(a.x, a.z) + a.size <= inner + 1e-4, `${id}: a piece leaves the sauce`);
      some.forEach((a, i) => some.forEach((b, j) => { if (j > i) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= a.size + b.size - 1e-4, `${id}: two pieces touch`); }));
    }
    for (const k of names) {
      assert.ok(kinds[k].length >= 5 && kinds[k].length <= 9, `${k}: ${kinds[k].length} pieces`);
      assert.ok(evenness(kinds[k], inner) > 0.7, `${id}/${k} alone is bunched: ${evenness(kinds[k], inner).toFixed(2)}`);
    }
  }
  await p.done();
});

test('choices: one per layer, unknown ids ignored', async () => {
  const p = await open('demo=dough');
  const r = await p.js(async () => {
    const { world } = window.__app, out = [];
    for (const id of ['classic', 'thin', 'stuffed', 'thin']) world.set('dough', id);
    world.set('sauce', 'tomato'); world.set('sauce', 'alfredo'); world.set('cheese', 'four');
    world.set('dough', 'pan'); world.set('sauce', 'toString'); world.set('crust', 'x'); world.toggle('pineapple', true); world.goto('nowhere');
    window.T.settle();
    out.push(window.T.agrees({ dough: 'thin', sauce: 'alfredo', cheese: 'four', toppings: [] }));
    const visible = (o) => o.visible;
    out.push(Object.values(world.models.dough).filter((d) => visible(d.object)).length, Object.values(world.models.sauce).filter((d) => visible(d.object)).length);
    return out;
  });
  assert.deepEqual(r, [true, 1, 1]);
  await p.done();
});

const covered = new Set();
for (const [seed, mode] of [[1, ''], [2, ''], [3, ''], [4, 'reduced']]) {
  test(`200 rapid random actions, seed ${seed} ${mode}: world and order agree, nothing left behind`, async () => {
    const p = await open(`demo=dough&${mode}`);
    const r = await p.js(async (seed) => {
      const { world, createOrder } = window.__app;
      const order = createOrder();
      let a = seed * 7919;
      const rand = (n) => { a = (a * 48271) % 2147483647; return a % n; };
      const pick = (list) => list[rand(list.length)];
      const meshes = window.T.meshes();
      let open = 0, count = 0;
      const seen = new Set();
      const watch = (x) => { open++; count++; x.then(() => { open--; }); };
      const log = [];
      for (let i = 0; i < 200; i++) {
        const what = rand(13);
        if (what < 4) {
          const kind = order.step;
          const ids = { dough: ['classic', 'thin', 'stuffed'], sauce: ['tomato', 'alfredo'], cheese: ['mozzarella', 'four'] }[kind];
          if (ids) { const id = pick(ids); if (order.pick(kind, id)) watch(world.set(kind, id)); }
        } else if (what < 8) { const id = pick(['pepperoni', 'mushroom', 'olive', 'pepper', 'basil']); watch(world.toggle(id, order.toggle(id))); }
        else if (what < 11) {
          const from = order.step;
          if (from === 'bake') { if (rand(2)) world.skipBake(); if (!world.peek().act && order.baked()) watch(world.goto(order.step)); }
          else if (order.next()) { if (from === 'toppings') watch(world.bake()); else if (from === 'name') watch(world.stamp()); else watch(world.goto(order.step)); }
        } else if (what === 11) { if (order.back()) watch(world.goto(order.step)); }
        else if (rand(5) === 0) { order.reset(); watch(world.reset()); }
        log.push(`${what}:${order.step}`);
        seen.add(order.step); if (world.peek().act) seen.add(world.peek().act);
        world.tick(rand(3) ? rand(12) / 100 : rand(9) / 10);
        if (rand(4) === 0) world.render();
        const want = { dough: order.dough, sauce: order.sauce, cheese: order.cheese, toppings: order.toppings };
        const w = world.peek();
        if (w.act !== 'reset' && (w.want.dough !== want.dough || w.want.sauce !== want.sauce || w.want.cheese !== want.cheese || [...w.want.toppings].sort().join() !== [...want.toppings].sort().join())) return { fail: `at ${i}`, log: log.slice(-8), want, got: w.want };
      }
      let settled = window.T.settle(15);
      if (order.step === 'bake') { order.baked(); watch(world.goto('name')); settled = window.T.settle(15); }
      await new Promise((r) => setTimeout(r, 0));
      const end = { dough: order.dough, sauce: order.sauce, cheese: order.cheese, toppings: order.toppings };
      const agrees = window.T.agrees(end), after = window.T.meshes(), got = world.peek();
      // the same order, put there at once, must give the same picture
      const steam = world.stage.food.getObjectByName('steam');
      steam.visible = false;
      world.setName(order.name); // as main.js does after the bake
      const grown = window.T.snapshot();
      world.apply(order, order.step); window.T.settle();
      steam.visible = false;
      return { settled, agrees, open, count, before: meshes, after, end, got, seen: [...seen], grown, placed: window.T.snapshot() };
    }, seed);
    assert.equal(r.fail, undefined, JSON.stringify(r));
    assert.ok(r.settled >= 0, 'still moving after 15 s: ' + JSON.stringify(r.got));
    assert.ok(r.agrees, JSON.stringify(r));
    assert.equal(r.open, 0, `${r.open} of ${r.count} promises never resolved`);
    assert.equal(r.after, r.before);
    samePicture(r.grown, r.placed, 'grown vs placed');
    for (const s of ['sauce', 'cheese', 'toppings', 'bake', 'name', 'done', 'reset']) covered.add(r.seen.includes(s) ? s : '');
    await p.done();
  });
}

test('the random runs went everywhere', () => {
  for (const s of ['sauce', 'cheese', 'toppings', 'bake', 'name', 'done', 'reset']) assert.ok(covered.has(s), s);
});

test('the bake ends the same way whether watched, skipped at any moment, or reduced', async () => {
  const states = [];
  for (const [name, skipAt, extra] of [['full', null, ''], ['skip 0', 0, ''], ['skip 0.7', 0.7, ''], ['skip 2.4', 2.4, ''], ['skip 4.6', 4.6, ''], ['reduced', null, 'reduced']]) {
    const p = await open(`demo=toppings&toppings=${ALL}&dough=stuffed&cheese=four&${extra}`);
    states.push([name, await p.js(async (skipAt) => {
      const { world, run } = window.__app;
      let ended = false;
      world.stage.turntable.rotation.y = 0;
      world.bake().then(() => { ended = true; });
      if (skipAt !== null) { if (skipAt) run(skipAt); world.skipBake(); }
      for (let i = 0; i < 480 && world.peek().busy; i++) world.tick(1 / 60);
      await new Promise((r) => setTimeout(r, 0));
      world.goto('name');
      window.T.settle(12);
      // steam goes on after the end; compare without it
      world.stage.food.getObjectByName('steam').visible = false;
      return { ended, busy: world.peek().busy, snap: window.T.snapshot() };
    }, skipAt)]);
    await p.done();
  }
  for (const [name, s] of states) { assert.ok(s.ended && !s.busy, name); samePicture(states[0][1].snap, s.snap, `full vs ${name}`); }
});

test('the last frame of the bake equals the frame after skipBake, steam included', async () => {
  const shot = async (skip) => {
    const p = await open(`demo=toppings&toppings=${ALL}`);
    const s = await p.js((skip) => {
      const { world } = window.__app;
      world.bake();
      if (skip) { for (let i = 0; i < 90; i++) world.tick(1 / 60); world.skipBake(); } else for (let i = 0; i < 600 && world.peek().act; i++) world.tick(1 / 60);
      // let the wobble of the last touch die out while steam (still) holds
      world.render(true);
      return window.T.snapshot();
    }, skip);
    await p.done();
    return s;
  };
  samePicture(await shot(false), await shot(true), 'full vs skipped');
});

test('the pizza is seen through the open mouth and hidden by the shut door', async () => {
  const p = await open(`demo=toppings&toppings=${ALL}`);
  const seen = await p.js(() => {
    const { world, run, Raycaster, Vector3 } = window.__app, out = {};
    world.bake();
    let t = 0;
    for (const at of [2.2, 3.2, 4.2]) {
      run(at - t); t = at;
      const oven = world.models.oven.object, all = [oven, world.pizza.root, world.models.peel.object];
      world.stage.main.updateMatrixWorld(true);
      // points on the front half of the crust and the cheese
      let hits = 0, tries = 0;
      for (const x of [-0.8, -0.4, 0, 0.4, 0.8]) for (const z of [0.9, 1.3, 1.6]) {
        const to = new Vector3(x, 0.15, z).applyMatrix4(world.pizza.root.matrixWorld), from = world.stage.camera.position.clone();
        const ray = new Raycaster(from, to.sub(from).normalize());
        const first = ray.intersectObjects(all, true).find((h) => { let o = h.object; while (o) { if (!o.visible) return false; o = o.parent; } return !h.object.material.transparent; });
        let o = first?.object; while (o && !all.includes(o)) o = o.parent;
        tries++; if (o === world.pizza.root) hits++;
      }
      out[at] = hits / tries;
    }
    return { seen: out, inMain: (() => { let o = world.models.oven.object; while (o.parent) o = o.parent; return o === world.stage.main; })() };
  });
  assert.ok(seen.inMain, 'the oven has to be in the sharp scene');
  assert.equal(seen.seen[3.2], 0, 'the shut door must hide all of it: ' + JSON.stringify(seen));
  assert.ok(seen.seen[2.2] > 0.6 && seen.seen[4.2] > 0.6, 'share of the pizza seen through the mouth: ' + JSON.stringify(seen));
  await p.done();
});

test('reset from any moment gives back the first scene', async () => {
  const p = await open('demo=dough');
  const r = await p.js(async (all) => {
    const { world, run, parseDemo } = window.__app;
    const first = window.T.snapshot(), out = [];
    for (const at of [0.05, 0.9, 1.6, 2.3, 3.3, 4.4, 5, 5.7, 7]) {
      const d = parseDemo(`?demo=toppings&toppings=${all}`);
      world.apply(d.order, 'toppings');
      world.setName('');
      let baked = false, back = false;
      world.bake().then(() => { baked = true; });
      run(at);
      world.reset().then(() => { back = true; });
      const t = window.T.settle();
      await new Promise((r) => setTimeout(r, 0));
      out.push({ at, t, baked, back, snap: window.T.snapshot() });
    }
    const d = parseDemo('?demo=done');
    world.apply(d.order, 'done');
    world.reset(); world.set('dough', 'thin'); // a tap before the reset is over
    window.T.settle();
    return { first, out, quick: window.T.agrees({ dough: 'thin', sauce: null, cheese: null, toppings: [] }) };
  }, ALL);
  for (const o of r.out) { assert.ok(o.t >= 0 && o.baked && o.back, JSON.stringify({ ...o, snap: 0 })); samePicture(r.first, o.snap, `reset at ${o.at}`); }
  assert.ok(r.quick);
  await p.done();
});

test('changing one layer late gives the same pizza as choosing it first', async () => {
  const p = await open(`demo=toppings&dough=classic&sauce=alfredo&cheese=four&toppings=olive,basil`);
  const [a, b] = await p.js(() => {
    const { world } = window.__app;
    const wanted = window.T.snapshot();
    world.set('dough', 'thin'); world.set('sauce', 'tomato'); world.set('cheese', 'mozzarella'); world.toggle('olive', false); world.toggle('pepper', true);
    window.__app.run(0.6);
    world.set('dough', 'classic'); world.set('sauce', 'alfredo'); world.set('cheese', 'four'); world.toggle('olive', true); world.toggle('pepper', false);
    window.T.settle();
    return [wanted, window.T.snapshot()];
  });
  samePicture(a, b, 'direct vs changed');
  await p.done();
});

test('a drag turns the table, keeps the camera, and runs on a little', async () => {
  const p = await open('demo=toppings');
  const pos = () => p.js(() => ({ cam: window.__app.world.stage.camera.matrixWorld.elements.join(), yaw: window.__app.world.peek().yaw }));
  const tick = (n) => p.js((n) => { for (let i = 0; i < n; i++) window.__app.world.tick(1 / 60); window.__app.world.render(); }, n);
  const a = await pos();
  await p.page.mouse.move(120, 300);
  await p.page.mouse.down();
  for (let i = 1; i <= 8; i++) { await p.page.mouse.move(120 + i * 12, 300 + i * 20); await tick(1); }
  const b = await pos();
  await p.page.mouse.up();
  await tick(12);
  const c = await pos();
  await tick(400);
  const d = await pos();
  await tick(60);
  assert.ok(b.yaw > a.yaw + 0.3);
  assert.ok(c.yaw > b.yaw + 0.05, 'inertia');
  assert.equal((await pos()).yaw, d.yaw, 'comes to rest');
  assert.deepEqual([b.cam, c.cam, d.cam], [a.cam, a.cam, a.cam]);
  await p.done();
});

for (const [w, h] of [[390, 844], [360, 640], [1280, 800]]) {
  test(`box, cutter and pizza are inside the free part of the screen at ${w}x${h}`, async () => {
    for (const step of ['name', 'done']) {
      const p = await open(`demo=${step}`, { w, h });
      const boxes = await p.js(() => {
        const { world } = window.__app, { stage, models } = world;
        world.render(true);
        const { W, H, rect } = stage.view, out = {};
        for (const [name, o] of [['box', models.box.object], ['cutter', models.cutter], ['pizza', world.pizza.root]]) {
          let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
          o.updateWorldMatrix(true, true);
          o.traverseVisible((m) => {
            if (!m.isMesh || m.isInstancedMesh) return;
            const a = m.geometry.attributes.position;
            for (let i = 0; i < a.count; i++) {
              const v = m.position.clone().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).project(stage.camera);
              const x = (v.x + 1) / 2 * W - rect.x, y = (1 - v.y) / 2 * H - rect.y;
              x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
            }
          });
          out[name] = [x0, rect.w - x1, y0, rect.h - y1].map(Math.round);
        }
        return out;
      });
      for (const [name, margins] of Object.entries(boxes)) assert.ok(margins.every((m) => m >= 0), `${step}/${name}: margins left,right,top,bottom ${margins}`);
      await p.done();
    }
  });
}

test('budget: under 90 calls and 160k triangles in every frame', async () => {
  let worst = { calls: 0, triangles: 0 };
  for (const dough of ['classic', 'thin', 'stuffed']) {
    const p = await open(`demo=toppings&toppings=${ALL}&dough=${dough}&cheese=four`);
    const r = await p.js(() => {
      const { world } = window.__app, max = { calls: 0, triangles: 0 };
      const look = (what) => { world.render(true); const s = world.stats(); if (s.calls > max.calls) { max.calls = s.calls; max.callsAt = what; } if (s.triangles > max.triangles) { max.triangles = s.triangles; max.trianglesAt = what; } };
      world.stage.invalidate(true); look('toppings');
      world.set('sauce', 'alfredo');
      for (let i = 0; i < 25; i++) { world.tick(0.1); look(`pour ${i / 10}`); }
      world.bake();
      for (let i = 0; i < 70; i++) { world.tick(0.1); look(`bake ${(i / 10).toFixed(1)}`); }
      world.goto('done');
      for (let i = 0; i < 20; i++) { world.tick(0.1); look(`done ${i / 10}`); }
      return max;
    });
    console.log(dough, JSON.stringify(r));
    worst = { calls: Math.max(worst.calls, r.calls), triangles: Math.max(worst.triangles, r.triangles) };
    await p.done();
  }
  assert.ok(worst.calls < 90, `${worst.calls} calls`);
  assert.ok(worst.triangles < 160000, `${worst.triangles} triangles`);
});

test('a scene at rest draws nothing', async () => {
  const p = await open('demo=toppings');
  assert.equal(await p.js(() => { const { world } = window.__app; window.T.settle(); let n = 0; for (let i = 0; i < 30; i++) { world.tick(1 / 60); if (world.render()) n++; } return n; }), 0);
  await p.done();
});

test('option pictures: every one is a different, see-through PNG', async () => {
  const p = await open('demo=toppings&toppings=olive');
  const r = await p.js(async () => {
    const { world } = window.__app;
    const before = window.T.snapshot(), out = [];
    for (const [kind, ids] of Object.entries({ dough: ['classic', 'thin', 'stuffed'], sauce: ['tomato', 'alfredo'], cheese: ['mozzarella', 'four'], toppings: ['pepperoni', 'mushroom', 'olive', 'pepper', 'basil'] })) {
      for (const id of ids) {
        const url = world.thumb(kind, id, 96);
        const img = new Image(); img.src = url; await img.decode();
        const c = document.createElement('canvas'); c.width = c.height = 96;
        const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, 96, 96).data;
        let solid = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) solid++;
        out.push({ id, url, w: img.width, corner: d[3], solid: solid / (96 * 96) });
      }
    }
    return { out, same: before === window.T.snapshot(), bad: world.thumb('sauce', 'x', 96) };
  });
  assert.equal(new Set(r.out.map((o) => o.url)).size, 12);
  for (const o of r.out) assert.ok(o.w === 96 && o.corner === 0 && o.solid > 0.2 && o.solid < 0.95, JSON.stringify({ ...o, url: 0 }));
  assert.equal(r.bad, '');
  assert.ok(r.same, 'taking pictures changed the scene');
  await p.done();
});
