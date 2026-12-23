// The pizza on the board: ball, dough, sauce, cheese, toppings.
// Every layer has a wanted choice and one track. A change starts from whatever is on screen at that moment,
// so taps may come at any time. All meshes are made once and only shown or hidden.
import * as THREE from 'three';
import { clock, ease } from '../clock.js';
import { OPTIONS } from '../data.js';
import { layoutSeats, sprinkle } from './seats.js';
import { clamp, createTrack, lerp, seg } from './track.js';

const SHREDS = 240;
const SKY = 3.4; // height that things fall from
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const ids = (kind) => OPTIONS[kind].map((o) => o.id);
const swell = (k) => ease.back(k); // rises past 1 and comes back

export function createPizza(models, food, { reduced = false, changed }) {
  const root = new THREE.Group();
  root.name = 'pizza';
  food.add(root);
  const tracks = { dough: createTrack({ reduced }), sauce: createTrack({ reduced }), cheese: createTrack({ reduced }) };
  for (const id of ids('toppings')) tracks[id] = createTrack({ reduced });

  const want = { dough: null, sauce: null, cheese: null, toppings: new Set() };
  const cook = { bake: 0, melt: 0, cuts: 0 };
  const shape = { shown: 'ball', w: 1, h: 1, grow: 1 }; // squash of the whole pizza
  const ride = { r: 1.4, y: 0.2 }; // radius and height that the layers lie on
  const lift = { sauce: 0, cheese: 0 }; // 1 = the layers above got out of the way of this one
  const jelly = { x: 0, v: 0 };
  let gone = 0; // 1 = shrunk away (reset)

  /* ---- meshes ---- */
  const ball = models.ball;
  root.add(ball);
  const layers = new THREE.Group(); // everything that lies on the dough
  root.add(layers);
  for (const id of ids('dough')) root.add(models.dough[id].object);
  const refInner = models.dough.classic.inner; // seats are laid out for this one

  const sauce = { shown: null, spread: 0 };
  for (const id of ids('sauce')) layers.add(models.sauce[id].object);
  const stream = createStream();
  food.add(stream.mesh);

  const cheese = { shown: null, scale: 1 };
  const places = sprinkle(SHREDS, 11);
  const shreds = {};
  for (const id of ids('cheese')) {
    const { geometry, material, colors } = models.cheese[id].shred;
    const mesh = new THREE.InstancedMesh(geometry, material, SHREDS);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const c = new THREE.Color();
    places.forEach((p, i) => mesh.setColorAt(i, c.set(colors[Math.floor(p.rand[4] * colors.length)])));
    shreds[id] = mesh;
    layers.add(mesh, models.cheese[id].melt.object);
  }
  const fall = places.map((p) => ({ y: 0, s: 1, delay: p.rand[3] * 0.85 }));

  const seats = layoutSeats(Object.fromEntries(ids('toppings').map((id) => [id, models.toppings[id].size])), refInner * 0.97);
  const pieces = {};
  for (const id of ids('toppings')) {
    const { geometry, material } = models.toppings[id];
    const mesh = new THREE.InstancedMesh(geometry, material, seats[id].length);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    layers.add(mesh);
    pieces[id] = { mesh, at: seats[id].map(() => ({ y: 0, s: 0, w: 1 })) };
  }
  layers.add(models.cuts.object);

  /* ---- drawing the current numbers ---- */
  const sauceTop = () => ride.y + (sauce.shown ? models.sauce[sauce.shown].height : 0);
  const cheeseTop = () => sauceTop() + (cheese.shown ? models.cheese[cheese.shown].height : 0);

  function drawShape() {
    const j = jelly.x, g = Math.max(0.0001, 1 - gone);
    root.scale.set(shape.w * (1 + j * 0.35) * g, shape.h * (1 - j) * g, shape.w * (1 + j * 0.35) * g);
    ball.visible = shape.shown === 'ball';
    layers.visible = !ball.visible;
    for (const id of ids('dough')) {
      const d = models.dough[id];
      d.object.visible = shape.shown === id;
      if (d.object.visible) { d.setGrow(shape.grow); d.setBake(cook.bake); }
    }
  }
  function drawSauce() {
    for (const id of ids('sauce')) {
      const s = models.sauce[id];
      s.object.visible = sauce.shown === id && sauce.spread > 0.001;
      if (!s.object.visible) continue;
      s.object.position.y = ride.y;
      s.object.scale.set(ride.r, 1, ride.r);
      s.setSpread(sauce.spread);
      s.setBake(cook.bake);
    }
  }
  function drawCheese() {
    const up = lift.sauce;
    const y0 = sauceTop();
    for (const id of ids('cheese')) {
      const mesh = shreds[id], melt = models.cheese[id].melt;
      const on = cheese.shown === id && up < 0.999;
      const left = 1 - seg(cook.melt, 0.35, 0.8);
      mesh.visible = on && left > 0;
      melt.object.visible = on && cook.melt > 0;
      if (melt.object.visible) {
        melt.object.position.y = y0 + up * 0.5;
        melt.object.scale.set(ride.r * (1 - up), 1, ride.r * (1 - up));
        melt.setMelt(cook.melt);
      }
      if (!mesh.visible) continue;
      const reach = ride.r * 0.93;
      places.forEach((p, i) => {
        const f = fall[i];
        const s = Math.max(0.0001, f.s * (1 - up) * left);
        // a loose tumble in the air that ends lying down
        const spin = f.y * 2.2;
        E.set((p.rand[0] - 0.5) * 0.5 + spin * (p.rand[1] - 0.3), p.rand[2] * Math.PI * 2 + spin, (p.rand[1] - 0.5) * 0.5 + spin * (p.rand[0] - 0.6));
        P.set(p.x * reach, y0 + 0.012 + p.rand[3] * 0.045 + f.y + up * 0.7, p.z * reach);
        mesh.setMatrixAt(i, M.compose(P, Q.setFromEuler(E), S.setScalar(s)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  function drawToppings() {
    const up = Math.max(lift.sauce, lift.cheese);
    const y0 = cheeseTop() - cook.melt * 0.012; // they sink a little into melted cheese
    const k = ride.r / refInner, fit = clamp(k, 0.5, 1.08); // smaller dough, smaller pieces: they never touch
    for (const id of ids('toppings')) {
      const { mesh, at } = pieces[id];
      models.toppings[id].setBake(cook.bake);
      mesh.visible = up < 0.999 && at.some((p) => p.s > 0.001);
      if (!mesh.visible) continue;
      at.forEach((p, i) => {
        const seat = seats[id][i];
        const s = Math.max(0.0001, p.s * seat.scale * fit * (1 - up));
        P.set(seat.x * k, y0 + p.y + up * 0.9, seat.z * k);
        Q.setFromAxisAngle(UP, seat.turn);
        E.set(Math.cos(seat.tilt) * (0.05 + p.y * 0.5), 0, Math.sin(seat.tilt) * (0.05 + p.y * 0.5));
        Q.premultiply(Q2.setFromEuler(E));
        mesh.setMatrixAt(i, M.compose(P, Q, S.set(s * p.w, s * (2 - p.w), s * p.w)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  function drawCuts() {
    const { object, set } = models.cuts;
    object.visible = cook.cuts > 0;
    if (!object.visible) return;
        set(cook.cuts);
  }
  function draw() { drawShape(); drawSauce(); drawCheese(); drawToppings(); drawCuts(); changed(); }

  /* ---- motion ---- */
  const poke = (force) => { if (!reduced) jelly.v += force; };
  const rideOf = (id) => ({ r: models.dough[id].inner, y: models.dough[id].top });

  function setDough(id) {
    const from = { ...shape }, start = { ...ride };
    const next = id ?? 'ball';
    const same = from.shown === next;
    const covered = !!(sauce.shown || want.toppings.size || cheese.shown);
    const A = same ? 0 : from.shown === 'ball' ? 0.26 : 0.2;
    const flat = from.shown === 'ball' ? { w: 1.42, h: 0.42 } : { w: 0.84, h: 0.5 };
    const g0 = next === 'ball' ? 1 : same ? from.grow : covered ? 1 : from.shown === 'ball' ? 0.12 : 0.4;
    const w0 = same ? from.w : from.shown === 'ball' ? 1.3 : next === 'ball' ? 1.5 : 0.84;
    const h0 = same ? from.h : from.shown === 'ball' ? 0.55 : 0.45;
    const to = id && rideOf(id);
    const tight = to && Math.min(start.r, to.r); // the layers fit on both doughs at the moment of the swap
    return tracks.dough.run(A + 0.78, (t) => {
      if (t < A) {
        if (to) ride.r = lerp(start.r, tight, seg(t, 0, A));
        const k = ease.inOut(t / A);
        Object.assign(shape, { w: lerp(from.w, flat.w, k), h: lerp(from.h, flat.h, k) });
      } else {
        const k = clamp((t - A) / 0.7), b = swell(k);
        shape.shown = next;
        shape.grow = next === 'ball' ? 1 : lerp(g0, 1, clamp(ease.out(clamp(k * 1.25))));
        shape.w = lerp(w0, 1, b);
        // height answers the width: wide = flat, then a small puff
        shape.h = k === 1 ? 1 : lerp(h0, 1, ease.out(k)) + Math.sin(k * Math.PI * 2) * -0.1 * (1 - k);
        if (to) {
          ride.r = lerp(A ? tight : start.r, to.r, seg(t, A, A + 0.35, ease.out));
          ride.y = A ? to.y : lerp(start.y, to.y, seg(t, 0, 0.2));
        }
      }
      draw();
    });
  }

  function setSauce(id) {
    const from = { shown: sauce.shown, spread: sauce.spread }, up0 = lift.sauce;
    const under = !!(cheese.shown || want.toppings.size);
    const wipe = from.shown && from.shown !== id && from.spread > 0 ? 0.34 : 0;
    const lead = id ? Math.max(wipe, up0 < 1 && under ? 0.3 : 0) : 0;
    const s0 = from.shown === id ? from.spread : 0;
    const pour = id ? 0.2 + 1.25 * (1 - s0) : 0;
    const total = id ? lead + pour + (under ? 0.55 : 0.3) : Math.max(0.34, up0 ? 0.4 : 0);
    let done = false;
    return tracks.sauce.run(total, (t) => {
      if (under || up0) lift.sauce = id && t < lead + pour ? (under ? lerp(up0, 1, seg(t, 0, 0.28)) : 0) : id ? 1 - swell(clamp((t - lead - pour) / 0.5)) : lerp(up0, 0, seg(t, 0, 0.4));
      if (wipe && t < wipe) { sauce.shown = from.shown; sauce.spread = from.spread * (1 - seg(t, 0, wipe)); }
      else if (id) {
        const k = lerp(s0, 1, clamp((t - lead - 0.2) / (pour - 0.2 || 1)));
        sauce.shown = id;
        sauce.spread = k;
        stream.set(id, k, t - lead, pour, ride.r, sauceTop());
      } else { sauce.shown = null; sauce.spread = 0; }
      if (!id) stream.hide();
      if (t >= total) {
        lift.sauce = 0;
        stream.hide();
        if (!done && under) { done = true; poke(0.9); }
      }
      draw();
    });
  }

  function setCheese(id) {
    const was = cheese.shown, up0 = lift.cheese;
    const start = fall.map((f) => ({ y: f.y, s: f.s }));
    const under = want.toppings.size > 0;
    const A = was || (id && under && up0 < 1) ? 0.28 : 0;
    const rain = 1.55;
    const total = id ? A + rain + (under ? 0.4 : 0) : Math.max(A, up0 ? 0.4 : 0.01);
    const land = 0.42;
    let hits = 0;
    return tracks.cheese.run(total, (t) => {
      if (under || up0) lift.cheese = !id ? lerp(up0, 0, seg(t, 0, 0.4)) : t < A + rain - 0.1 ? (under ? lerp(up0, 1, seg(t, 0, 0.28)) : 0) : 1 - swell(clamp((t - A - rain + 0.1) / 0.45));
      if (t < A && was) {
        cheese.shown = was;
        fall.forEach((f, i) => { const k = seg(t, f.delay * 0.12, 0.17 + f.delay * 0.12, ease.in); f.s = start[i].s * (1 - k); f.y = start[i].y + k * 0.3; });
      } else {
        cheese.shown = id;
        fall.forEach((f) => {
          const u = t - A - f.delay;
          if (!id || u <= 0) { f.s = id ? 0 : 1; f.y = 0; return; }
          f.s = clamp(u / 0.08);
          f.y = u < land ? SKY * (1 - (u / land) ** 2) : hop(u - land, 0.24, 0.16);
        });
        if (id && !under && t > A + land && hits < 3 && t > A + land + hits * 0.25) { hits++; poke(0.18); }
      }
      if (t >= total) { lift.cheese = 0; fall.forEach((f) => { f.y = 0; f.s = 1; }); }
      draw();
    });
  }

  function setTopping(id, on) {
    const { at } = pieces[id];
    const from = at.map((p) => ({ ...p }));
    const n = at.length, land = 0.36, gap = 0.065;
    const total = (n - 1) * gap + (on ? land + 0.42 : 0.34);
    let hits = 0;
    return tracks[id].run(total, (t) => {
      at.forEach((p, i) => {
        const u = t - i * gap, f = from[i];
        if (!on) {
          const k = clamp(u / 0.34);
          p.s = f.s * (1 - ease.in(k));
          p.y = f.y * (1 - k) + Math.sin(Math.min(1, k * 1.15) * Math.PI) * 0.55 * Math.min(1, f.s);
          p.w = lerp(1, 0.82, Math.sin(k * Math.PI));
        } else if (f.s > 0.05) { // caught on its way out: come back from there
          const k = clamp(u / 0.4);
          p.s = lerp(f.s, 1, swell(k)); p.y = f.y * (1 - ease.bounce(k)); p.w = 1;
        } else if (u <= 0) { p.s = 0; } else if (u < land) {
          p.s = clamp(u / 0.1); p.y = SKY * (1 - (u / land) ** 2); p.w = 0.86;
        } else {
          const v = u - land;
          p.s = 1; p.y = hop(v, 0.26, 0.2);
          p.w = 1 + 0.32 * Math.exp(-v * 11) * Math.cos(v * 24);
          if (hits <= i) { hits = i + 1; poke(0.3); }
        }
      });
      if (t >= total) at.forEach((p) => { p.s = on ? 1 : 0; p.y = 0; p.w = 1; });
      draw();
    });
  }

  /* ---- public ---- */
  const setters = { dough: setDough, sauce: setSauce, cheese: setCheese };
  const all = () => Object.values(tracks);
  // once it has been in the oven there is no raw layer to pour: changes just appear
  const settleIfCooked = (track, promise) => { if (cook.bake > 0) track.finish(); return promise; };

  const api = {
    root, want, cook, seats, pieces, ride,
    set(kind, id) {
      if (!setters[kind] || (id !== null && !ids(kind).includes(id))) return Promise.resolve(false);
      if (want[kind] === id) return tracks[kind].promise;
      want[kind] = id;
      return settleIfCooked(tracks[kind], setters[kind](id));
    },
    toggle(id, on = !want.toppings.has(id)) {
      if (!pieces[id]) return Promise.resolve(false);
      if (want.toppings.has(id) === !!on) return tracks[id].promise;
      if (on) want.toppings.add(id); else want.toppings.delete(id);
      return settleIfCooked(tracks[id], setTopping(id, !!on));
    },
    /** Everything at its end, nothing moving. */
    finish() { all().forEach((t) => t.finish()); jelly.x = jelly.v = 0; draw(); },
    /** Straight to a set of choices. */
    jump({ dough = null, sauce: s = null, cheese: c = null, toppings = [] } = {}) {
      api.set('dough', dough); api.set('sauce', s); api.set('cheese', c);
      for (const id of ids('toppings')) api.toggle(id, toppings.includes(id));
      api.finish();
    },
    setCooked(next) { Object.assign(cook, next); draw(); },
    setGone(k) { gone = k; drawShape(); changed(); },
    poke,
    get busy() { return all().some((t) => t.busy) || jelly.x !== 0; },
    count: () => ids('toppings').reduce((a, id) => a + (pieces[id].mesh.visible ? pieces[id].at.filter((p) => p.s > 0.001).length : 0), 0),
    /** What is on screen, for tests. */
    shown: () => ({
      dough: shape.shown === 'ball' ? null : shape.shown,
      sauce: sauce.shown, cheese: cheese.shown,
      toppings: ids('toppings').filter((id) => pieces[id].at.some((p) => p.s > 0.001)),
    }),
    tick(dt, idle) {
      if (jelly.x || jelly.v) {
        for (let left = Math.min(dt, 0.5); left > 0; left -= 1 / 120) {
          const h = Math.min(left, 1 / 120);
          jelly.v += (-420 * jelly.x - 17 * jelly.v) * h;
          jelly.x += jelly.v * h;
        }
        if (Math.abs(jelly.x) < 2e-4 && Math.abs(jelly.v) < 8e-3) jelly.x = jelly.v = 0;
        jelly.x = clamp(jelly.x, -0.12, 0.12);
        drawShape(); changed();
      }
      if (idle && shape.shown === 'ball' && !tracks.dough.busy) {
        const k = Math.sin(clock.t * 2.6) * 0.022;
        root.scale.set(1 - k * 0.6, 1 + k, 1 - k * 0.6);
        root.rotation.z = Math.sin(clock.t * 1.3) * 0.012;
        changed();
      } else if (root.rotation.z) { root.rotation.z = 0; drawShape(); }
    },
    draw,
  };
  draw();
  return api;
}

/** One small bounce of height h over `dur` seconds, then rest. */
const hop = (t, dur, h) => (t >= dur ? 0 : 4 * h * (t / dur) * (1 - t / dur));

// The falling sauce: a thin column. Its foot runs along the spiral; higher up it is already further on, as
// poured liquid is, so it curls. The points are few enough to move by hand every frame.
const SAUCE_COLOR = { tomato: '#dd2c18', alfredo: '#f8edcb' };
export const spiral = (q, turns = 3.5) => { const a = turns * Math.PI * 2 * Math.sqrt(q); return [q * Math.cos(a), q * Math.sin(a)]; };
function createStream() {
  const SIDES = 12, ROWS = 26, H = 9; // H: from here it is above the frame in every pose
  const geo = new THREE.CylinderGeometry(1, 1, 1, SIDES, ROWS, true);
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 }));
  mesh.name = 'stream';
  mesh.castShadow = true;
  mesh.visible = false;
  mesh.frustumCulled = false;
  return {
    mesh,
    hide() { mesh.visible = false; },
    /** k: how much is poured, t: seconds since the pour began, end: seconds when it stops. */
    set(id, k, t, end, r, y) {
      mesh.visible = t > 0 && t < end + 0.24;
      if (!mesh.visible) return;
      mesh.material.color.set(SAUCE_COLOR[id]);
      const foot = H * (1 - clamp(t / 0.2) ** 2), head = H * (1 - clamp((t - end) / 0.24) ** 2);
      for (let row = 0; row <= ROWS; row++) {
        const up = 1 - row / ROWS; // three builds the cylinder from the top down
        const h = lerp(foot, Math.max(foot, head), up ** 1.6);
        const [cx, cz] = spiral(clamp(k + h * 0.012));
        const thick = 0.05 + 0.014 * h ** 0.5 + 0.008 * Math.sin(h * 5 + t * 30) + 0.1 * Math.exp(-h * 9);
        const tall = 0.35 + 0.55 * Math.exp(-h * 9), flat = Math.sqrt(1 - tall * tall); // leans up where it flares
        for (let i = 0; i <= SIDES; i++) {
          const n = row * (SIDES + 1) + i, a = (i / SIDES) * Math.PI * 2;
          pos.setXYZ(n, cx * r * 0.9 + Math.sin(a) * thick, y + h, cz * r * 0.9 + Math.cos(a) * thick);
          nor.setXYZ(n, Math.sin(a) * flat, tall, Math.cos(a) * flat);
        }
      }
      pos.needsUpdate = nor.needsUpdate = true;
    },
  };
}
