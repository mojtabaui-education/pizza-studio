// Joins the three parts: the order (state), the scene (world) and the interface (ui).
import { createOrder, parseDemo } from './state.js';
import { createWorld } from './world.js';
import { COPY } from './ui/copy.js';
import { createLayout } from './ui/layout.js';
import { createUI, showNoWebgl } from './ui/ui.js';

const query = new URLSearchParams(location.search);
const capture = query.has('capture');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.getElementById('gl');

function hasWebgl() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

async function start() {
  // The box lid is drawn with canvas text, so the font has to be there before the first name.
  await Promise.all([500, 700, 800].map((w) => document.fonts.load(`${w} 20px "Yekan Bakh"`, 'پیتزا'))).catch(() => {});

  const clip = query.has('reel') ? await import('./reel.js') : null; // the site films itself; visitors never load this
  const demo = parseDemo(clip?.START ?? location.search);
  const order = demo?.order ?? createOrder();
  const world = createWorld(canvas, { reduced, maxDpr: 2, fixedDpr: capture ? devicePixelRatio : 0, still: !!demo?.still });
  canvas.setAttribute('aria-label', COPY.scene);

  const thumbs = new Map();
  const thumb = (kind, id) => {
    const key = `${kind}/${id}`;
    if (!thumbs.has(key)) thumbs.set(key, world.thumb(kind, id, 192));
    return thumbs.get(key);
  };

  const ui = createUI({
    order, thumb, reduced,
    on: {
      pick(kind, id) { if (order.pick(kind, id)) world.set(kind, id); ui.sync(); },
      toggle(id) { world.toggle(id, order.toggle(id)); ui.sync(); },
      name(text) { world.setName(order.rename(text)); },
      next, back, skip: () => { if (baking) world.skipBake(); else served(); }, // ?demo=reveal has no bake running
    },
  });
  const layout = createLayout({ world, ...ui.el, field: () => ui.field, reduced });
  const frame = (dt) => { world.tick(dt); world.render(); };

  function show(opts = {}) {
    ui.goto(order.step, opts);
    layout.setMode(order.step === 'bake' ? 'baking' : 'desk');
    layout.update(opts.instant ? 0 : 0.7);
  }

  let run = 0; // a new run makes the ends of older sequences harmless
  let baking = false;
  function served() {
    if (!order.baked()) return;
    world.setName(order.name);
    world.goto('name');
    show();
  }
  async function bake() {
    const mine = ++run;
    show();
    baking = true;
    await world.bake();
    baking = false;
    if (mine === run) served();
  }
  async function stamp() {
    const mine = ++run;
    ui.hidePanel();
    await world.stamp();
    if (mine !== run) return;
    world.goto('done');
    show();
  }
  function next() {
    const from = order.step;
    if (from === 'done') { run += 1; order.reset(); world.reset(); show(); return; }
    if (!order.next()) return;
    if (from === 'toppings') bake();
    else if (from === 'name') stamp();
    else { world.goto(order.step); show(); }
  }
  function back() {
    if (order.back()) { world.goto(order.step); show(); }
  }

  world.bindDrag(canvas);
  show({ instant: true });
  if (demo) world.apply(order, demo.step);
  if (demo?.step === 'bake') {
    bake();
    if (demo.t !== null) for (let t = 0; t < demo.t - 1e-6; t += 1 / 60) world.tick(Math.min(1 / 60, demo.t - t));
  }
  const frozen = demo?.t != null && demo.step === 'bake';

  const reel = clip?.createReel({ world, order, thumb, reduced });

  world.tick(0);
  world.render(true);
  window.__app = { world, order, frame, reel };
  window.__ready = true;

  if (capture) return;
  let last = 0;
  let id = 0;
  const loop = (now) => {
    id = requestAnimationFrame(loop);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (frozen) world.render(); else frame(dt);
  };
  const wake = () => {
    cancelAnimationFrame(id);
    last = 0;
    if (!document.hidden) id = requestAnimationFrame(loop);
  };
  document.addEventListener('visibilitychange', wake);
  wake();
}

if (hasWebgl()) start(); else { showNoWebgl(); window.__ready = true; }
