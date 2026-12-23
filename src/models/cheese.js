// Cheese: one shred for the rain of raw cheese, and the melted sheet it turns into.
// The sheet is a height field on a disc of radius 1. Where it dips below its own origin it is under the sauce,
// so the holes and the ragged edge are cut by the sauce itself.
import * as THREE from 'three';
import { rng } from '../clock.js';
import { TAU, smooth, lin, ringNoise, fieldNoise, gridIndex, gridNormals, canvasTexture, softSpot, food } from './lib.js';

const N = 72;
const BODY = 0.034; // thickness of the melted sheet
const UNDER = -0.05;
const HEIGHT = 0.05; // what lies on the cheese rests this far above the sauce
const RISE = 0.4; // share of setMelt that one spot takes to well up

const KINDS = {
  mozzarella: {
    seed: 41,
    shreds: ['#fbedc8', '#f8e4b3', '#fff4d9'],
    patches: null,
  },
  four: {
    seed: 57,
    // white mozzarella, yellow gouda, orange cheddar and a little blue
    shreds: ['#fbedc8', '#fbedc8', '#ffd23f', '#ffd23f', '#f59b1c', '#f59b1c', '#9fc4c6'],
    patches: ['255,240,204', '255,206,58', '247,150,30', '240,240,220'],
  },
};

/** One bent strand, lying along x, about 0.26 long. */
function shredGeometry() {
  const ALONG = 4, AROUND = 4;
  const pos = [];
  for (let i = 0; i <= ALONG; i++) {
    const t = (i / ALONG) * 2 - 1;
    const fat = Math.sqrt(1 - t ** 6); // closed, rounded ends
    for (let k = 0; k <= AROUND; k++) {
      const a = (k % AROUND) / AROUND * TAU;
      pos.push(0.13 * t, 0.006 + 0.022 * (1 - t * t) + Math.sin(a) * 0.016 * fat, 0.02 * Math.sin(t * 1.9) + Math.cos(a) * 0.023 * fat);
    }
  }
  const p = new Float32Array(pos);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(gridNormals(p, ALONG, AROUND, { wrap: true, sign: 1, pole: [0, 1, 0] }), 3));
  g.setIndex(gridIndex(ALONG, AROUND));
  return g;
}

function meltMap(kind) {
  return canvasTexture(512, 512, (g, W) => {
    const r = rng(kind.seed + 3);
    const inDisc = (reach = 0.86) => { const rad = Math.sqrt(r()) * reach, a = r() * TAU; return [W / 2 + Math.cos(a) * rad * W / 2, W / 2 + Math.sin(a) * rad * W / 2]; };
    g.fillStyle = '#ffeec6'; g.fillRect(0, 0, W, W);
    if (kind.patches) {
      // patches of each cheese, a little soft where they run into each other
      for (let i = 0; i < 22; i++) {
        const [x, y] = inDisc(0.9), type = i % kind.patches.length, size = 60 + r() * 46;
        softSpot(g, x, y, size, size * (0.7 + r() * 0.5), kind.patches[type], 1, r() * 3, 0.78);
        if (type === 3) { // blue veins and crumbs
          // marbling: short wandering trails of soft blue crumbs
          for (let v = 0; v < 7; v++) {
            let vx = x + (r() - 0.5) * size * 1.1, vy = y + (r() - 0.5) * size * 1.1, turn = r() * TAU;
            for (let k = 0; k < 5; k++) {
              softSpot(g, vx, vy, 5 + r() * 5, 4 + r() * 4, '64,132,156', 0.8, r() * 3, 0.45);
              turn += (r() - 0.5) * 1.6; vx += Math.cos(turn) * 8; vy += Math.sin(turn) * 8;
            }
          }
        }
      }
    } else {
      for (let i = 0; i < 30; i++) softSpot(g, r() * W, r() * W, 40 + r() * 50, 30 + r() * 40, '255,222,150', 0.4, r() * 3);
      for (let i = 0; i < 16; i++) softSpot(g, r() * W, r() * W, 30 + r() * 30, 24 + r() * 24, '255,250,234', 0.6, r() * 3);
    }
    // browned blisters
    g.globalCompositeOperation = 'multiply';
    for (let i = 0; i < (kind.patches ? 12 : 22); i++) {
      const [x, y] = inDisc(0.84), s = 13 + r() * 17;
      softSpot(g, x, y, s, s * (0.7 + r() * 0.4), '240,172,80', 0.85, r() * 3, 0.3);
      softSpot(g, x + (r() - 0.5) * 6, y + (r() - 0.5) * 6, s * 0.45, s * 0.38, '200,120,48', 0.75, r() * 3, 0.3);
    }
    g.globalCompositeOperation = 'source-over';
    // herb flecks
    for (let i = 0; i < 150; i++) {
      const x = r() * W, y = r() * W;
      g.fillStyle = r() < 0.75 ? `rgba(${52 + r() * 30},${104 + r() * 30},${36 + r() * 16},0.9)` : 'rgba(188,54,30,0.85)';
      g.save(); g.translate(x, y); g.rotate(r() * 3.14);
      g.beginPath(); g.ellipse(0, 0, 2.4 + r() * 2.2, 1.2 + r() * 0.9, 0, 0, TAU); g.fill();
      g.restore();
    }
  });
}

function meltGeometry(kind) {
  const r = rng(kind.seed);
  const edgeN = ringNoise(kind.seed + 1, [2, 3, 5, 7, 11]);
  const lumps = fieldNoise(kind.seed + 2);
  // holes that the sauce shows through: a few big, more small, none alike
  const holes = [];
  for (let tries = 0; holes.length < 12 && tries < 600; tries++) {
    const size = holes.length < 3 ? 0.1 + r() * 0.04 : holes.length < 7 ? 0.065 + r() * 0.03 : 0.035 + r() * 0.025;
    const rad = 0.14 + Math.sqrt(r()) * 0.66, a = r() * TAU;
    const h = { x: Math.cos(a) * rad, z: Math.sin(a) * rad, rx: size * (1 + r() * 0.7), rz: size, turn: r() * 3.14, lobes: 2 + Math.floor(r() * 3), wob: 0.08 + r() * 0.2 };
    if (holes.every((o) => Math.hypot(o.x - h.x, o.z - h.z) > (o.rx + h.rx) * 1.5 + 0.1)) holes.push(h);
  }
  const smin = (a, b, k) => { const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k)); return b + (a - b) * h - k * h * (1 - h); };

  const n = (N + 1) * (N + 1);
  const pos = new Float32Array(n * 3), color = new Float32Array(n * 3), uv = new Float32Array(n * 2), aMelt = new Float32Array(n);
  const thin = lin('#ffb35c');
  let o = 0;
  for (let i = 0; i <= N; i++) {
    for (let j = 0; j <= N; j++) {
      // square to disc, keeping the cells even
      const u = (j / N) * 2 - 1, v = (i / N) * 2 - 1;
      let rad = 0, phi = 0;
      if (u !== 0 || v !== 0) {
        if (Math.abs(u) > Math.abs(v)) { rad = u; phi = (Math.PI / 4) * (v / u); } else { rad = v; phi = Math.PI / 2 - (Math.PI / 4) * (u / v); }
      }
      const x = rad * Math.cos(phi), z = rad * Math.sin(phi);
      const rr = Math.hypot(x, z), a = Math.atan2(z, x);
      // distance inside the cheese: positive on it, negative in a hole or beyond the ragged edge
      let d = 0.89 + 0.06 * edgeN(a) - rr;
      for (const h of holes) {
        const c = Math.cos(h.turn), s = Math.sin(h.turn);
        const lx = (x - h.x) * c + (z - h.z) * s, lz = -(x - h.x) * s + (z - h.z) * c;
        const wob = 1 + h.wob * Math.sin(Math.atan2(lz, lx) * h.lobes + h.turn * 5);
        d = smin(d, (Math.hypot(lx / h.rx, lz / h.rz) - wob) * h.rz, 0.04);
      }
      let y;
      if (d > 0) {
        const round = (1 - (1 - Math.min(1, d / 0.085)) ** 2.4) ** 0.45; // a fat rolled edge
        const blob = 0.017 * lumps(x * 3.6, z * 3.6, 2) + 0.01 * Math.max(0, lumps(x * 8 + 3, z * 8 + 3, 1));
        y = (BODY + blob * smooth(0.01, 0.11, d)) * round;
      } else y = Math.max(UNDER, d * 1.3);
      pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z;
      // thin cheese at an edge lets the sauce glow through
      const k = smooth(0, 0.07, d);
      for (let c = 0; c < 3; c++) color[o * 3 + c] = thin[c] + (1 - thin[c]) * k;
      uv[o * 2] = x * 0.5 + 0.5; uv[o * 2 + 1] = z * 0.5 + 0.5;
      // patches melt one after another
      aMelt[o] = (1 - RISE) * (0.5 + 0.5 * lumps(x * 2.4 + 40, z * 2.4 + 40, 2));
      o++;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(gridNormals(pos, N, N, { sign: 1 }), 3));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aMelt', new THREE.BufferAttribute(aMelt, 1));
  g.setIndex(gridIndex(N, N));
  return g;
}

function buildCheese(kind) {
  const uMelt = { value: 0 };
  const material = food({ roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.18, map: meltMap(kind) }, {
    lift: 0.1, uniforms: { uMelt },
    vertex: {
      key: 'melt',
      pars: /* glsl */`
        attribute float aMelt;
        uniform float uMelt;`,
      position: /* glsl */`
        transformed.y = mix( ${UNDER.toFixed(3)}, transformed.y, smoothstep( aMelt, aMelt + ${RISE.toFixed(2)}, uMelt ) );`,
    },
  });
  const mesh = new THREE.Mesh(meltGeometry(kind), material);
  mesh.receiveShadow = true; // a thin sheet: what stands on it casts, it does not
  const object = new THREE.Group().add(mesh);
  return {
    shred: {
      geometry: shredGeometry(),
      material: food({ vertexColors: false, roughness: 0.46, clearcoat: 0.3, clearcoatRoughness: 0.3 }, { lift: 0.12 }),
      colors: kind.shreds,
    },
    melt: {
      object,
      // it wells up from under the sauce, patch by patch
      setMelt(k) { mesh.visible = k > 0.001; uMelt.value = k; },
    },
    height: HEIGHT,
  };
}

export function createCheese() {
  const cheese = {};
  for (const id in KINDS) { cheese[id] = buildCheese(KINDS[id]); cheese[id].melt.setMelt(0); }
  return cheese;
}
