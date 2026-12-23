// Test page for the world alone (world.html), without the interface. ?run lets the clock run by itself.
import { Raycaster, Vector3 } from 'three';
import { createWorld } from '../world.js';
import { createOrder, parseDemo } from '../state.js';

const q = new URLSearchParams(location.search);
const world = createWorld(document.getElementById('gl'), { reduced: q.has('reduced'), still: q.has('still'), fixedDpr: Number(q.get('dpr')) || 0 });
const layout = () => {
  const W = innerWidth, H = innerHeight, wide = W > H && W >= 900;
  world.resize(W, H, wide ? { x: 0, y: 0, w: W - 440, h: H } : { x: 0, y: H * 0.12, w: W, h: H * (world.peek().act === 'bake' ? 0.72 : 0.52) });
};
layout();
addEventListener('resize', layout);
const demo = parseDemo(location.search);
const order = demo?.order ?? createOrder();
world.apply(order, demo?.step ?? 'dough');
world.bindDrag(document.getElementById('gl'));
if (demo?.step === 'bake') { world.bake(); if (demo.t !== null) world.tick(demo.t); }
/** Advance n seconds in frames, drawing only the last one. */
const run = (sec, dt = 1 / 60) => { for (let t = 0; t < sec - 1e-6; t += dt) world.tick(Math.min(dt, sec - t)); world.render(true); };
world.render(true);
window.__app = { Raycaster, Vector3, layout, world, order, run, createOrder, parseDemo };
window.__ready = true;
if (q.has('run')) {
  let last = performance.now();
  const loop = (now) => { world.tick(Math.min(0.1, (now - last) / 1000)); last = now; world.render(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
