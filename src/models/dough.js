// The dough ball and the three bases. One closed surface each; growing and rising are morph targets,
// so the ball becomes the base without a swap.
import * as THREE from 'three';
import { rng } from '../clock.js';
import { TAU, lerp, smooth, lin, mix3, ringNoise, fieldNoise, gridIndex, gridNormals, canvasTexture, softSpot, food } from './lib.js';

const SEG = 120; // around
const N_A = 3, N_B1 = 11, N_B2 = 12, N_C = 8; // rings: underside, outer curve of the rim, inner shoulder, flat
const SLOPE = N_A + N_B1; // first ring of the inner shoulder
const FLAT = SLOPE + N_B2; // first ring of the flat
const ROWS = FLAT + N_C;
const POOL = 0.035; // how far up the inner shoulder the sauce stands

const SPECS = {
  classic: { R: 1.8, rimW: 0.45, rimH: 0.37, top: 0.085, hAmp: 0.05, wAmp: 0.05, rAmp: 0.007, bulges: 5, bulgeAmp: 0.17, seed: 11 },
  thin: { R: 1.88, rimW: 0.2, rimH: 0.13, top: 0.045, hAmp: 0.08, wAmp: 0.08, rAmp: 0.005, bulges: 6, bulgeAmp: 0.3, seed: 23 },
  stuffed: { R: 1.84, rimW: 0.58, rimH: 0.48, top: 0.095, hAmp: 0.035, wAmp: 0.035, rAmp: 0.006, bulges: 4, bulgeAmp: 0.08, seed: 37, stuffed: true },
};

const RAW = { crest: lin('#f8e3b6'), side: lin('#f1d6a2'), crease: lin('#e8c98f'), flat: lin('#f0d8a8') };
const BAKED = { crest: lin('#ebb15c'), bulge: lin('#da9440'), side: lin('#f0c47e'), crease: lin('#dc9e4e'), flat: lin('#f2d49a'), under: lin('#eec98c') };
const CHEESE_RAW = { body: lin('#ffb72c'), tip: lin('#ffd768') };
const CHEESE_BAKED = { body: lin('#ffc640'), tip: lin('#ffe184') };

/** Shape functions of one base: every ring of the profile, at every angle, for each state. */
function shaper(spec) {
  const r = rng(spec.seed);
  const nH = ringNoise(spec.seed + 1, [2, 3, 5]), nW = ringNoise(spec.seed + 2, [2, 3, 4]), nR = ringNoise(spec.seed + 3, [2, 3, 5, 7]);
  const lumpN = fieldNoise(spec.seed + 4);
  const bulges = [];
  for (let i = 0; i < spec.bulges; i++) {
    bulges.push({ at: ((i + 0.2 + r() * 0.6) / spec.bulges) * TAU, w: 0.17 + r() * 0.17, amp: spec.bulgeAmp * (0.55 + r() * 0.45) });
  }
  const bulge = (a) => {
    let s = 0;
    for (const b of bulges) {
      let d = Math.abs(a - b.at) % TAU;
      if (d > Math.PI) d = TAU - d;
      s += b.amp * Math.exp(-((d / b.w) ** 2));
    }
    return s;
  };

  // the rim at one angle
  const rim = (a, state) => {
    const bu = bulge(a);
    let H = spec.rimH * (1 + spec.hAmp * nH(a) + bu);
    let w = spec.rimW * (1 + spec.wAmp * nW(a) + bu * 0.3);
    let R = spec.R * (1 - spec.rAmp + spec.rAmp * nR(a)) - 0.01 + bu * 0.05;
    if (state === 'risen') { H *= 1.09 + bu * 0.8; w *= 1.02; }
    if (state === 'puff') { H *= 1.16; R *= 0.965; }
    const ax = w * 0.46;
    return { H, ax, cx: R - ax, ri: R - w };
  };

  /** Point of ring i (may be fractional) at angle a. Returns [radius, y]. */
  const profile = (i, a, state) => {
    if (state === 'lump') return lump(i, a);
    const { H, ax, cx, ri } = rim(a, state);
    if (i <= N_A) return [cx * (i / N_A), 0];
    if (i <= SLOPE) {
      const ph = -Math.PI / 2 + ((i - N_A) / N_B1) * Math.PI;
      const c = Math.cos(ph);
      return [cx + ax * Math.sign(c) * Math.abs(c) ** 0.88, H / 2 + (H / 2) * Math.sin(ph)];
    }
    if (i <= FLAT) {
      // a round shoulder that tucks under where it meets the flat
      const t = Math.sin(((i - SLOPE) / N_B2) * Math.PI / 2);
      return [cx - (cx - ri) * t, spec.top + (H - spec.top) * (1 - t ** 2.3) ** 0.56];
    }
    const rad = ri * (1 - (i - FLAT) / N_C);
    let y = spec.top;
    if (state === 'puff') y += 0.11 * (1 - (rad / ri) ** 2);
    return [rad, y];
  };

  // the compact lump: a slightly squashed ball sitting on a flat patch
  const lump = (i, a) => {
    if (i <= N_A) return [0.46 * (i / N_A), 0];
    const nB = N_B1 + N_B2;
    const j = i - N_A;
    const psi0 = -0.997, psi1 = 0.62;
    const psi = j <= nB ? lerp(psi0, psi1, j / nB) : lerp(psi1, Math.PI / 2, (j - nB) / N_C);
    const wob = 1 + 0.028 * lumpN(Math.cos(a) * 1.3 + 5, Math.sin(a) * 1.3 + psi * 1.1 + 5) * smooth(psi0, -0.5, psi) * smooth(Math.PI / 2, 1.05, psi);
    return [0.85 * Math.cos(psi) * wob, 0.42 + (psi < 0 ? 0.5 : 0.62 * wob) * Math.sin(psi)];
  };

  return { profile, bulge, bulges };
}

function surface(shape, state) {
  const pos = new Float32Array((ROWS + 1) * (SEG + 1) * 3);
  let o = 0;
  for (let i = 0; i <= ROWS; i++) {
    for (let j = 0; j <= SEG; j++) {
      const a = (j % SEG) / SEG * TAU;
      const [rad, y] = shape.profile(i, a, state);
      pos[o++] = Math.cos(a) * rad; pos[o++] = y; pos[o++] = -Math.sin(a) * rad;
    }
  }
  const normal = gridNormals(pos, ROWS, SEG, { wrap: true, sign: -1, pole: [0, 1, 0] });
  for (let j = 0; j <= SEG; j++) { normal[j * 3] = 0; normal[j * 3 + 1] = -1; normal[j * 3 + 2] = 0; } // underside centre
  return { pos, normal };
}

/* The cheese of a stuffed rim: a fat bead squeezed out all along the inner shoulder, with a few drips. */
const BEAD_AROUND = 9;
function beadPlan(seed) {
  const r = rng(seed);
  const wob = ringNoise(seed + 1, [3, 5, 8]);
  const blobs = [];
  for (let i = 0; i < 9; i++) blobs.push({ at: ((i + 0.1 + r() * 0.7) / 9) * TAU, w: 0.1 + r() * 0.16, amp: 0.035 + r() * 0.06, drip: r() < 0.5 ? 0.6 + r() * 0.9 : 0 });
  const near = (a, at) => { let d = Math.abs(a - at) % TAU; if (d > Math.PI) d = TAU - d; return d; };
  return {
    // thickness of the bead, and how far it runs down, at angle a
    at(a) {
      let rho = 0.092 + 0.016 * wob(a), drip = 0;
      for (const b of blobs) {
        const d = near(a, b.at);
        rho += b.amp * Math.exp(-((d / b.w) ** 2));
        drip += b.drip * Math.exp(-((d / 0.15) ** 2));
      }
      return { rho, drip };
    },
  };
}
function bead(shape, plan, state) {
  const pos = new Float32Array((SEG + 1) * (BEAD_AROUND + 1) * 3);
  const centre = SLOPE + 0.15 * N_B2;
  let o = 0;
  for (let j = 0; j <= SEG; j++) {
    const a = (j % SEG) / SEG * TAU;
    const { rho, drip } = plan.at(a);
    for (let k = 0; k <= BEAD_AROUND; k++) {
      const al = (k % BEAD_AROUND) / BEAD_AROUND * TAU;
      let rad, y;
      if (state === 'lump') {
        const p = shape.profile(centre, a, 'lump');
        rad = p[0] * 0.6; y = 0.42 + (p[1] - 0.42) * 0.6;
      } else {
        // walk along the dough's own surface, then stand off it: the bead hugs the shoulder
        const p0 = shape.profile(centre - 0.5, a, state), p1 = shape.profile(centre + 0.5, a, state);
        const speed = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        const c = Math.cos(al), s = Math.sin(al);
        const along = c * rho * (c > 0 ? 1.15 + drip * 1.5 : 1.05);
        // it runs down the shoulder but stops short of the tuck, easing to a halt so no two rings land on one spot
        const step = along / speed, room = step > 0 ? FLAT - 1.6 - centre : centre - SLOPE - 0.6;
        const i = centre + room * Math.tanh(step / room);
        const q = shape.profile(i, a, state), q0 = shape.profile(i - 0.3, a, state), q1 = shape.profile(i + 0.3, a, state);
        let tx = q1[0] - q0[0], ty = q1[1] - q0[1];
        const l = Math.hypot(tx, ty) || 1;
        tx /= l; ty /= l;
        const out = (s * 0.9 - 0.08) * rho * (c > 0 ? 1 - 0.25 * Math.min(1, drip) * c : 1);
        rad = q[0] + ty * out; y = q[1] - tx * out; // (ty, -tx): off the surface, up and inwards
      }
      pos[o++] = Math.cos(a) * rad; pos[o++] = y; pos[o++] = -Math.sin(a) * rad;
    }
  }
  return { pos, normal: gridNormals(pos, SEG, BEAD_AROUND, { wrap: true, wrapRows: true, sign: -1, pole: [0, 1, 0] }) };
}

function toastMap(shape, seed) {
  return canvasTexture(1024, 128, (g, W, H) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'multiply';
    const r = rng(seed);
    const crest = (N_B1 / (N_B1 + N_B2)) * H;
    const spot = (x, y, rx, ry, rgb, al, rot) => { for (const dx of [-W, 0, W]) softSpot(g, x + dx, y, rx, ry, rgb, al, rot, 0.05); };
    // the bulges catch the most heat
    for (const b of shape.bulges) {
      const x = (b.at / TAU) * W;
      spot(x, crest + (r() - 0.5) * 8, 30 + b.w * 70, 24, '214,136,58', 0.7, (r() - 0.5) * 0.3);
      spot(x + (r() - 0.5) * 16, crest + (r() - 0.5) * 6, 13, 9, '176,98,40', 0.55, r() * 3);
    }
    for (let i = 0; i < 22; i++) spot(r() * W, crest + (r() - 0.5) * 40, 14 + r() * 24, 8 + r() * 10, '222,150,70', 0.3 + r() * 0.3, (r() - 0.5) * 0.5);
    for (let i = 0; i < 16; i++) spot(r() * W, crest + (r() - 0.5) * 34, 4 + r() * 5, 3.5 + r() * 4, '178,104,46', 0.35 + r() * 0.3, r() * 3);
    // the edge rows are what the underside and the flat sample: keep them clean
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, 3); g.fillRect(0, H - 3, W, 3);
  }, { repeatX: true });
}

const STATES = ['lump', 'puff', 'risen'];
const join = (x, y) => { const out = new Float32Array(x.length + y.length); out.set(x); out.set(y, x.length); return out; };

function buildBase(spec) {
  const shape = shaper(spec);
  const base = surface(shape, 'base');
  const targets = STATES.map((s) => surface(shape, s));
  const n = base.pos.length / 3;

  let color = new Float32Array(n * 3), aBake = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const flatN = fieldNoise(spec.seed + 9);
  for (let i = 0; i <= ROWS; i++) {
    for (let j = 0; j <= SEG; j++) {
      const a = (j % SEG) / SEG * TAU;
      const v = (i - N_A) / (N_B1 + N_B2); // 0 outer foot of the rim, 1 where it meets the flat
      const o = i * (SEG + 1) + j;
      const up = base.normal[o * 3 + 1];
      const bu = shape.bulge(a) / spec.bulgeAmp;
      let raw, baked;
      if (v <= 0) { raw = RAW.side; baked = BAKED.under; } else if (v >= 1) {
        const wob = 0.5 + 0.5 * flatN(base.pos[o * 3] * 2.2, base.pos[o * 3 + 2] * 2.2);
        raw = mix3(RAW.flat, RAW.crest, wob * 0.4);
        baked = mix3(BAKED.flat, BAKED.side, wob * 0.35);
      } else {
        const top = smooth(-0.2, 0.75, up); // 1 on the crest
        const foot = smooth(0.8, 1, v); // the tuck where rim meets flat
        raw = mix3(mix3(RAW.side, RAW.crest, top), RAW.crease, foot * 0.8);
        baked = mix3(mix3(BAKED.side, mix3(BAKED.crest, BAKED.bulge, Math.min(1, bu) * 0.7), top), BAKED.crease, foot * 0.7);
      }
      color.set(raw, o * 3); aBake.set(baked, o * 3);
      uv[o * 2] = j / SEG; uv[o * 2 + 1] = 1 - v;
    }
  }

  const index = gridIndex(ROWS, SEG, true);
  let position = base.pos, normal = base.normal;
  const morphs = targets.map((t) => ({ pos: t.pos, normal: t.normal }));
  let split = 0;

  if (spec.stuffed) {
    const plan = beadPlan(spec.seed + 5);
    const b0 = bead(shape, plan, 'base');
    const bT = STATES.map((s) => bead(shape, plan, s));
    const bn = b0.pos.length / 3;
    const bColor = new Float32Array(bn * 3), bBake = new Float32Array(bn * 3), bUv = new Float32Array(bn * 2);
    for (let k = 0; k < bn; k++) {
      const up = smooth(0.2, 0.95, b0.normal[k * 3 + 1]);
      bColor.set(mix3(CHEESE_RAW.body, CHEESE_RAW.tip, up), k * 3);
      bBake.set(mix3(CHEESE_BAKED.body, CHEESE_BAKED.tip, up * up), k * 3);
    }
    split = index.length;
    for (const i of gridIndex(SEG, BEAD_AROUND, true)) index.push(i + n);
    position = join(position, b0.pos); normal = join(normal, b0.normal);
    morphs.forEach((m, k) => { m.pos = join(m.pos, bT[k].pos); m.normal = join(m.normal, bT[k].normal); });
    color = join(color, bColor); aBake = join(aBake, bBake); uv = join(uv, bUv);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.setAttribute('aBake', new THREE.BufferAttribute(aBake, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  g.morphTargetsRelative = true;
  const delta = (t, b) => { const d = new Float32Array(t.length); for (let i = 0; i < d.length; i++) d[i] = t[i] - b[i]; return new THREE.BufferAttribute(d, 3); };
  g.morphAttributes.position = morphs.map((m) => delta(m.pos, position));
  g.morphAttributes.normal = morphs.map((m) => delta(m.normal, normal));

  const uBake = { value: 0 };
  const doughMat = food({ roughness: 0.56, clearcoat: 0.28, clearcoatRoughness: 0.32 }, { bake: 'attr', toast: toastMap(shape, spec.seed + 7), uBake, lift: 0.12 });
  let material = doughMat;
  if (split) {
    g.addGroup(0, split, 0);
    g.addGroup(split, index.length - split, 1);
    material = [doughMat, food({ roughness: 0.36, clearcoat: 0.5, clearcoatRoughness: 0.2 }, { bake: 'attr', uBake, lift: 0.3 })];
  }
  const mesh = new THREE.Mesh(g, material);
  mesh.castShadow = mesh.receiveShadow = true;
  const object = new THREE.Group().add(mesh);

  // where the sauce may reach: the point of the shoulder that stands POOL above the flat
  let inner = 0;
  for (let j = 0; j < SEG; j += 4) {
    const a = (j / SEG) * TAU;
    for (let i = FLAT; i > SLOPE; i -= 0.1) {
      const q = shape.profile(i - 0.1, a, 'base');
      if (q[1] >= spec.top + POOL) { inner += q[0] / (SEG / 4); break; }
    }
  }
  inner = Math.round(inner * 1000) / 1000;

  const inf = mesh.morphTargetInfluences;
  return {
    object, inner, top: spec.top,
    lump: { position: targets[0].pos, normal: targets[0].normal, color, index: split ? index.slice(0, split) : index, count: n },
    setGrow(k) { inf[0] = 1 - k; inf[1] = Math.sin(Math.PI * k) * 0.55 * k; },
    setBake(k) { uBake.value = k; inf[2] = k; },
  };
}

export function createDough() {
  const dough = {};
  for (const id in SPECS) dough[id] = buildBase(SPECS[id]);

  // The ball is the classic base at grow 0, as a plain mesh.
  const { position, normal, color, index, count } = dough.classic.lump;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position.slice(0, count * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal.slice(0, count * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(color.slice(0, count * 3), 3));
  g.setIndex(index);
  const ball = new THREE.Mesh(g, food({ roughness: 0.56, clearcoat: 0.28, clearcoatRoughness: 0.32 }, { lift: 0.09 }));
  ball.castShadow = ball.receiveShadow = true;

  for (const id in dough) { delete dough[id].lump; dough[id].setGrow(1); dough[id].setBake(0); }
  return { ball, dough };
}
