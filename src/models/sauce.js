// Sauce: a glossy pool built for radius 1. It grows from where it is poured: every vertex knows the moment
// the pour reaches it, and stays tucked under the dough's surface until then.
import * as THREE from 'three';
import { rng } from '../clock.js';
import { TAU, smooth, lin, mix3, ringNoise, fieldNoise, gridIndex, gridNormals, canvasTexture, food } from './lib.js';

const SEG = 96;
const RINGS = [];
for (let i = 0; i <= 30; i++) RINGS.push((i / 30) * 0.86);
for (let i = 1; i <= 10; i++) RINGS.push(0.86 + (i / 10) * 0.24); // close rings where the edge rounds over
const HEIGHT = 0.036;
const UNDER = -0.035;
const TUCK = 0.045; // the sheet runs on this far under the rim, so no dough shows where the rim is narrow
const FLOW = 0.5; // how fast the pool creeps outwards from the pour, in radii per unit of spread
const SPLASH = 0.075; // the pour covers this much at once
const FRONT = 0.07; // width of the rising front, in units of spread

// The pour: where the stream lands for spread k. The same curve as the falling stream in world/pizza.js.
const pourAt = (k) => { const a = 3.5 * TAU * Math.sqrt(k); return [0.9 * k * Math.cos(a), 0.9 * k * Math.sin(a)]; };

const LOOKS = {
  tomato: {
    seed: 3,
    raw: { body: '#dd2c18', pool: '#c7200f', thin: '#ea4a28' },
    baked: { body: '#c42412', pool: '#a81a0c', thin: '#b9300f' },
    material: { roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 },
    lift: 0.1,
    flecks: [['150,24,10', 60, 1.3, 0.4], ['255,160,100', 60, 1.2, 0.3], ['58,110,40', 30, 2, 0.75]],
  },
  alfredo: {
    seed: 8,
    raw: { body: '#f8edcb', pool: '#f1dfae', thin: '#fbf3dc' },
    baked: { body: '#f6e2aa', pool: '#edcf8a', thin: '#e3b96a' },
    material: { roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.16 },
    lift: 0.06,
    flecks: [['70,56,46', 120, 1.4, 0.8], ['74,128,52', 60, 2.3, 0.8], ['214,170,92', 60, 2, 0.4]],
  },
};

// pepper, herbs, seeds: tiny marks that are multiplied into the colour
function fleckMap(seed, kinds) {
  return canvasTexture(256, 256, (g, W) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, W);
    const r = rng(seed);
    for (const [rgb, n, size, alpha] of kinds) {
      g.fillStyle = `rgba(${rgb},${alpha})`;
      for (let i = 0; i < n; i++) {
        const x = r() * W, y = r() * W, a = r() * 3.14, s = size * (0.6 + r() * 0.8);
        for (const dx of [-W, 0, W]) for (const dy of [-W, 0, W]) {
          g.save(); g.translate(x + dx, y + dy); g.rotate(a);
          g.beginPath(); g.ellipse(0, 0, s * 1.5, s * 0.8, 0, 0, TAU); g.fill();
          g.restore();
        }
      }
    }
  }, { repeatX: true });
}

function buildSauce(look) {
  const rows = RINGS.length - 1;
  const n = (rows + 1) * (SEG + 1);
  const pos = new Float32Array(n * 3), color = new Float32Array(n * 3), aBake = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const aFlow = new Float32Array(n * 3); // arrival time, and the way the front runs here
  const edgeN = ringNoise(look.seed, [2, 3, 5, 8]);
  const bump = fieldNoise(look.seed + 1);
  const path = [];
  for (let i = 0; i <= 480; i++) path.push(pourAt(i / 480));
  const raw = Object.fromEntries(Object.entries(look.raw).map(([k, v]) => [k, lin(v)]));
  const baked = Object.fromEntries(Object.entries(look.baked).map(([k, v]) => [k, lin(v)]));

  let latest = 0;
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= SEG; j++) {
      const a = (j % SEG) / SEG * TAU;
      const rad = RINGS[i];
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      // when does the pool get here, and from where
      let t = Infinity, from = 0, near = Infinity;
      for (let p = 0; p < path.length; p++) {
        const d = Math.hypot(x - path[p][0], z - path[p][1]);
        const at = p / 480 + Math.max(0, d - SPLASH) / FLOW;
        if (at < t) { t = at; from = p; }
        if (d < near) near = d;
      }
      const d = 1 + 0.012 * edgeN(a) - rad; // distance inside the rim line
      let y;
      if (d + TUCK >= 0) {
        const round = Math.sqrt(1 - (1 - Math.min(1, (d + TUCK) / 0.075)) ** 2);
        const pool = 0.013 * Math.exp(-(((d - 0.085) / 0.05) ** 2)); // it stands a little higher against the rim
        const ridge = 0.005 * Math.cos(Math.min(1, near / 0.12) * Math.PI) * smooth(0, 0.2, d); // the pour leaves a soft swirl
        y = (HEIGHT + pool + ridge + 0.004 * bump(x * 3.1, z * 3.1)) * round;
        latest = Math.max(latest, t);
      } else y = UNDER * smooth(0, -0.035, d + TUCK);
      const o = i * (SEG + 1) + j;
      pos.set([x, y, z], o * 3);
      let fx = x - path[from][0], fz = z - path[from][1];
      const fl = Math.hypot(fx, fz) || 1;
      aFlow.set([t, fx / fl, fz / fl], o * 3);
      const thin = 1 - smooth(0, 0.06, d), pooled = Math.exp(-(((d - 0.085) / 0.06) ** 2)) * 0.7 + 0.25 * (0.5 + 0.5 * bump(x * 2.3 + 9, z * 2.3));
      color.set(mix3(mix3(raw.body, raw.pool, pooled), raw.thin, thin * 0.8), o * 3);
      aBake.set(mix3(mix3(baked.body, baked.pool, pooled), baked.thin, smooth(0.12, 0, d)), o * 3);
      uv.set([x * 1.1 + 0.5, z * 1.1 + 0.5], o * 2);
    }
  }
  const normal = gridNormals(pos, rows, SEG, { wrap: true, sign: -1, pole: [0, 1, 0] });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.setAttribute('aBake', new THREE.BufferAttribute(aBake, 3));
  g.setAttribute('aFlow', new THREE.BufferAttribute(aFlow, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(gridIndex(rows, SEG, true));

  const uTime = { value: 0 };
  const map = fleckMap(look.seed + 2, look.flecks);
  map.wrapT = THREE.RepeatWrapping;
  const material = food({ ...look.material, map }, {
    bake: 'attr', lift: look.lift, uniforms: { uSauceTime: uTime },
    vertex: {
      key: 'sauce',
      pars: /* glsl */`
        attribute vec3 aFlow;
        uniform float uSauceTime;`,
      // the front is a slope: lean the normal the way it runs
      normal: /* glsl */`
        float sauceUp = smoothstep( 0.0, ${FRONT.toFixed(3)}, uSauceTime - aFlow.x );
        objectNormal = normalize( objectNormal + vec3( aFlow.y, 0.0, aFlow.z ) * ( 1.0 - sauceUp ) * sauceUp * 5.0 );`,
      position: /* glsl */`
        transformed.y = mix( ${UNDER.toFixed(3)}, transformed.y, sauceUp );`,
    },
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true; // flat on the dough: it has nothing to cast on
  const object = new THREE.Group().add(mesh);
  const extra = Math.max(0, latest + FRONT + 0.01 - 1); // the last of the pool closes up as the pour ends
  const uBake = material.userData.uBake;
  return {
    object, height: HEIGHT,
    setSpread(k) { uTime.value = k <= 0 ? -1 : k + extra * smooth(0.6, 1, k); },
    setBake(k) { uBake.value = k; },
  };
}

export function createSauce() {
  const sauce = {};
  for (const id in LOOKS) { sauce[id] = buildSauce(LOOKS[id]); sauce[id].setSpread(1); }
  return sauce;
}
