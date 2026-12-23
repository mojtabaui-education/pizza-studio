// Dev gallery: one model, or the assembled pizza, under the real stage light.
//
//   m=ball | dough.classic | sauce.tomato | cheese.four | toppings.basil | cuts | oven | peel | cutter | box | pizza | tris
//   grow= bake= spread= melt= cut= door= glow= open= stamp= name=      setter values, 0..1
//   pizza / layers: dough=classic sauce=tomato cheese=mozzarella toppings=pepperoni,basil|all|none   on=none (bare)
//   camera: pose=dough|toppings|...  el= az= zoom=   big (use the whole canvas)   spin= (turntable, degrees)
import * as THREE from 'three';
import '../style.css';
import { createStage, POSES } from '../stage/stage.js';
import { stepClock, rng } from '../clock.js';
import { createModels } from './index.js';

const q = new URLSearchParams(location.search);
const num = (key, d) => (q.has(key) && q.get(key) !== '' ? +q.get(key) : d);
const stage = createStage(document.getElementById('gl'));
const models = createModels();
const what = q.get('m') || 'pizza';
const [kind, id] = what.split('.');
const bake = num('bake', 0);
const TOPPINGS = Object.keys(models.toppings);

function tris(root) {
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const g = o.geometry;
    n += ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1);
  });
  return Math.round(n);
}

const dummy = new THREE.Object3D();
function scatter(entry, spots, y, { tilt = 0.12, seed = 1, colors = null, lift = 0 } = {}) {
  const mesh = new THREE.InstancedMesh(entry.geometry, entry.material, spots.length);
  const r = rng(seed);
  const c = new THREE.Color();
  spots.forEach(([x, z], i) => {
    dummy.position.set(x, y + lift * r(), z);
    dummy.rotation.set((r() - 0.5) * tilt, r() * Math.PI * 2, (r() - 0.5) * tilt);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (colors) mesh.setColorAt(i, c.set(colors[Math.floor(r() * colors.length)]));
  });
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// Places for n pieces of each of the 5 toppings: rings, with the kinds interleaved.
function toppingSpots(kindIndex, radius, per = 9) {
  const out = [];
  const r = rng(77 + kindIndex * 13);
  const rings = [[0.3, 2], [0.62, 3], [0.9, 4]].slice(0, per > 6 ? 3 : 2);
  let ringNo = 0;
  for (const [rr, n] of rings) {
    for (let i = 0; i < n; i++) {
      const a = ((i + (kindIndex + ringNo * 1.7) / 5) / n) * Math.PI * 2 + ringNo * 0.9;
      const rad = (rr + (r() - 0.5) * 0.08) * radius;
      out.push([Math.cos(a) * rad, Math.sin(a) * rad]);
    }
    ringNo++;
  }
  return out;
}

function buildPizza(o = {}) {
  const g = new THREE.Group();
  const dough = models.dough[o.dough || 'classic'];
  dough.setGrow(num('grow', 1));
  dough.setBake(bake);
  g.add(dough.object);
  let y = dough.top;
  if (o.sauce) {
    const s = models.sauce[o.sauce];
    s.object.position.y = y;
    s.object.scale.set(dough.inner, 1, dough.inner);
    s.setSpread(num('spread', 1));
    s.setBake(bake);
    g.add(s.object);
    y += s.height;
  }
  if (o.cheese) {
    const c = models.cheese[o.cheese];
    const melt = num('melt', bake);
    c.melt.object.position.y = y;
    c.melt.object.scale.set(dough.inner, 1, dough.inner);
    c.melt.setMelt(melt);
    g.add(c.melt.object);
    if (melt < 0.99) {
      const r = rng(5);
      const spots = [];
      for (let i = 0; i < 240; i++) {
        const rad = Math.sqrt(r()) * dough.inner * 0.9, a = r() * Math.PI * 2;
        spots.push([Math.cos(a) * rad, Math.sin(a) * rad]);
      }
      const shreds = scatter(c.shred, spots, y, { tilt: 0.5, seed: 9, colors: c.shred.colors, lift: 0.03 });
      shreds.scale.y = 1 - melt * 0.8;
      g.add(shreds);
    }
    y += c.height * (0.4 + 0.6 * melt);
  }
  for (const name of o.toppings || []) {
    const t = models.toppings[name];
    t.setBake(bake);
    g.add(scatter(t, toppingSpots(TOPPINGS.indexOf(name), dough.inner - t.size * 0.6), y, { seed: 20 + TOPPINGS.indexOf(name) }));
  }
  if (num('cut', 0) > 0) { models.cuts.set(num('cut', 0)); g.add(models.cuts.object); }
  return g;
}

const picked = (q.get('toppings') || '').split(',').filter((t) => TOPPINGS.includes(t));
const toppingList = q.get('toppings') === 'all' ? TOPPINGS : picked;
let pose = { ...POSES.dough };
let subject = null;

if (kind === 'pizza') {
  subject = buildPizza({ dough: q.get('dough') || 'classic', sauce: q.get('sauce') || 'tomato', cheese: q.get('cheese') || 'mozzarella', toppings: q.has('toppings') ? toppingList : ['pepperoni', 'basil'] });
} else if (kind === 'ball') {
  subject = models.ball;
} else if (kind === 'dough') {
  subject = buildPizza({ dough: id });
} else if (kind === 'sauce') {
  subject = buildPizza({ dough: q.get('dough') || 'classic', sauce: id });
} else if (kind === 'cheese') {
  subject = buildPizza({ dough: q.get('dough') || 'classic', sauce: q.get('sauce') || 'tomato', cheese: id });
} else if (kind === 'toppings') {
  if (q.get('on') === 'none') {
    // bare pieces on the board, close up
    const t = models.toppings[id];
    t.setBake(bake);
    subject = scatter(t, [[-0.45, -0.3], [0.4, -0.35], [0, 0.28], [-0.62, 0.42], [0.66, 0.36]], 0, { seed: 3 });
    pose = { el: 35, az: 0, w: 1.9, d: 1.5, h: 0.3, y: 0.3 };
  } else {
    subject = buildPizza({ dough: q.get('dough') || 'classic', sauce: q.get('sauce') || 'tomato', cheese: q.get('cheese') || 'mozzarella', toppings: [id] });
  }
} else if (kind === 'cuts') {
  q.set('cut', q.get('cut') || '1');
  subject = buildPizza({ dough: q.get('dough') || 'classic', sauce: 'tomato', cheese: 'mozzarella', toppings: ['pepperoni'] });
} else if (kind === 'oven') {
  stage.props.oven.visible = false;
  stage.turntable.visible = stage.contact.visible = false;
  models.oven.setDoor(num('door', 0));
  models.oven.setGlow(num('glow', 0));
  subject = models.oven.object;
  stage.main.add(subject);
  stage.setShadowArea(6, -2.6);
  if (q.has('lamp')) { // the world's warm light inside the oven
    const l = new THREE.PointLight('#ff8a3c', num('lamp', 1) * 40, 16, 1.6);
    l.position.set(0, 1.35, -0.7);
    stage.main.add(l);
  }
  if (q.has('pizza')) {
    // a pizza on the peel, to check that it passes the mouth
    const p = buildPizza({ dough: 'stuffed', sauce: 'tomato', cheese: 'mozzarella', toppings: [] });
    p.position.y = models.peel.top;
    models.peel.object.add(p);
    models.peel.object.position.set(0, models.oven.mouth.y, num('pizza', 2.4));
    stage.main.add(models.peel.object);
  }
  pose = { el: 19, az: 0, w: 5.3, d: 3.2, h: 4.3, y: 1.75, z: -1.2 };
} else if (kind === 'peel') {
  stage.turntable.visible = stage.contact.visible = false;
  subject = models.peel.object;
  stage.main.add(subject);
  stage.setShadowArea(6, 1.6);
  pose = { el: 40, az: 0, w: 5, d: 8, h: 0.6, y: 0.1, z: 1.7 };
} else if (kind === 'cutter') {
  subject = models.cutter;
  stage.turntable.visible = stage.contact.visible = false;
  stage.main.add(subject);
  subject.rotation.y = 0.5;
  pose = { el: 38, az: 0, w: 2.6, d: 2, h: 1, y: 0.4 };
} else if (kind === 'box') {
  stage.turntable.visible = stage.contact.visible = false;
  if (q.has('name')) models.box.setName(q.get('name'));
  models.box.setOpen(num('open', 0));
  models.box.setStamp(num('stamp', 0));
  subject = models.box.object;
  stage.main.add(subject);
  pose = { el: 40, az: 0, w: 3.6, d: 3.4, h: 0.6, y: 0.2 };
}
if (subject && !subject.parent) stage.food.add(subject);

// triangle counts for the report
if (kind === 'tris') {
  const count = {};
  count.ball = tris(models.ball);
  for (const k of ['dough', 'sauce']) for (const i in models[k]) count[`${k}.${i}`] = tris(models[k][i].object);
  for (const i in models.cheese) {
    const c = models.cheese[i];
    c.melt.setMelt(1);
    count[`cheese.${i}.melt`] = tris(c.melt.object);
    count[`cheese.${i}.shred`] = Math.round((c.shred.geometry.index ? c.shred.geometry.index.count : c.shred.geometry.attributes.position.count) / 3);
  }
  for (const i in models.toppings) { const g = models.toppings[i].geometry; count[`toppings.${i}`] = Math.round((g.index ? g.index.count : g.attributes.position.count) / 3); }
  models.cuts.set(1);
  for (const k of ['cuts', 'oven', 'peel', 'box']) count[k] = tris(models[k].object);
  count.cutter = tris(models.cutter);
  window.__tris = count;
}

if (q.has('pose') && POSES[q.get('pose')]) pose = { ...POSES[q.get('pose')] };
if (q.has('el')) pose.el = num('el', pose.el);
if (q.has('az')) pose.az = num('az', 0);
const zoom = num('zoom', 1);
pose.w /= zoom; pose.d /= zoom; pose.h /= zoom;
if (q.has('y')) pose.y = num('y', pose.y);
stage.turntable.rotation.y = THREE.MathUtils.degToRad(num('spin', 0));
if (q.has('sharp')) stage.setBlur(0);

const layout = () => {
  const W = innerWidth, H = innerHeight;
  stage.resize(W, H, q.has('big') ? { x: 0, y: 0, w: W, h: H } : { x: 0, y: H * 0.1, w: W, h: H * 0.54 });
};
layout();
addEventListener('resize', layout);
stage.setPose(pose, 0);

const tag = document.getElementById('tag');
tag.textContent = `${what}${subject ? '  ' + tris(subject) + ' tris' : ''}`;
if (q.has('notag')) tag.remove();

let last = performance.now();
let frames = 0;
function loop(now) {
  stepClock(Math.min(0.1, (now - last) / 1000));
  last = now;
  stage.render(true);
  if (++frames === 3) {
    const i = stage.renderer.info.render;
    window.__info = { calls: i.calls, triangles: i.triangles };
  }
  requestAnimationFrame(loop);
}
window.__gallery = { stage, models };
(document.fonts?.ready ?? Promise.resolve()).then(() => {
  stage.render(true);
  requestAnimationFrame(loop);
  window.__ready = true;
});
