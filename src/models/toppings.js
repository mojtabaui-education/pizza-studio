// The five toppings. Each is one light mesh lying flat on y = 0, meant for an InstancedMesh.
// All of them reach a little below 0, so no gap shows when the cheese under them is uneven.
import * as THREE from 'three';
import { rng } from '../clock.js';
import { TAU, smooth, lin, mix3, ringNoise, gridIndex, gridNormals, canvasTexture, softSpot, food } from './lib.js';

const ROOT = -0.022;
const attr = (g, name, arr, size) => g.setAttribute(name, new THREE.BufferAttribute(arr instanceof Float32Array ? arr : new Float32Array(arr), size));
const entry = (geometry, material, size, height) => {
  const uBake = material.userData.uBake;
  return { geometry, material, size, height, setBake(k) { uBake.value = k; } };
};

/* ---- pepperoni: a chunky disc, curled rim, darker dimpled middle ---- */
function pepperoni() {
  const SEG = 24, R = 0.2;
  const rings = [[0, 0.036], [0.055, 0.037], [0.105, 0.04], [0.148, 0.05], [0.176, 0.062], [0.194, 0.052], [0.2, 0.03], [0.197, ROOT]];
  const wobH = ringNoise(71, [2, 3, 5]), wobR = ringNoise(72, [3, 4, 7]);
  const r = rng(73);
  const dents = Array.from({ length: 6 }, () => { const a = r() * TAU, d = 0.03 + r() * 0.08; return [Math.cos(a) * d, Math.sin(a) * d, 0.022 + r() * 0.014]; });
  const rows = rings.length - 1, n = (rows + 1) * (SEG + 1);
  const pos = new Float32Array(n * 3), color = new Float32Array(n * 3), uv = new Float32Array(n * 2), move = new Float32Array(n * 3);
  const mid = lin('#d8d8d8'), crest = lin('#ffffff'), wall = lin('#c4a6a0'), pit = lin('#9c8a8a');
  let o = 0;
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= SEG; j++) {
      const a = (j % SEG) / SEG * TAU;
      const rad = rings[i][0] * (1 + 0.025 * wobR(a) * (i / rows));
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      let y = rings[i][1];
      const rimK = smooth(0.1, 0.176, rings[i][0]);
      if (i < rows) y *= 1 + 0.14 * wobH(a) * rimK;
      let dent = 0;
      for (const [dx, dz, w] of dents) dent += Math.exp(-(((x - dx) ** 2 + (z - dz) ** 2) / (w * w)));
      dent = Math.min(1, dent) * (1 - rimK);
      y -= 0.009 * dent;
      pos.set([x, y, z], o * 3);
      const c = i >= rows - 1 ? wall : mix3(mix3(mid, crest, rimK), pit, dent * 0.8);
      color.set(c, o * 3);
      uv.set([x / (R * 2.1) + 0.5, z / (R * 2.1) + 0.5], o * 2);
      // in the oven the rim lifts and pulls in: a cup
      const lift = i >= rows - 1 ? 0 : rimK;
      move.set([-x * 0.07 * lift, 0.02 * lift - 0.004 * (1 - rimK), -z * 0.07 * lift], o * 3);
      o++;
    }
  }
  const g = new THREE.BufferGeometry();
  attr(g, 'position', pos, 3);
  attr(g, 'normal', gridNormals(pos, rows, SEG, { wrap: true, sign: -1, pole: [0, 1, 0] }), 3);
  attr(g, 'color', color, 3); attr(g, 'uv', uv, 2); attr(g, 'aMove', move, 3);
  g.setIndex(gridIndex(rows, SEG, true));
  const map = canvasTexture(128, 128, (c, W) => {
    const q = rng(74);
    c.fillStyle = '#d4371f'; c.fillRect(0, 0, W, W);
    for (let i = 0; i < 16; i++) softSpot(c, q() * W, q() * W, 10 + q() * 12, 8 + q() * 10, '190,40,22', 0.6, q() * 3);
    // flecks stay off the wall, where they would smear into streaks
    const spot = () => { const a = q() * TAU, d = Math.sqrt(q()) * 0.41 * W; return [W / 2 + Math.cos(a) * d, W / 2 + Math.sin(a) * d]; };
    for (let i = 0; i < 30; i++) softSpot(c, ...spot(), 2.6 + q() * 3.4, 2.2 + q() * 2.8, '246,150,112', 0.95, q() * 3, 0.5);
    for (let i = 0; i < 26; i++) softSpot(c, ...spot(), 2 + q() * 2.6, 2 + q() * 2.4, '142,26,14', 0.9, q() * 3, 0.4);
  });
  const material = food({ roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.16, map }, { bake: lin('#d9a28c'), move: true, lift: 0.1 });
  return entry(g, material, R, 0.06);
}

/* ---- mushroom: a slice with the cap-and-stem silhouette ---- */
function mushroom() {
  const H = 0.045, BEVEL = 0.014, SPAN = 0.37;
  const half = [[0, -0.155], [0.045, -0.15], [0.063, -0.118], [0.055, -0.06], [0.052, -0.018], [0.1, -0.032], [0.148, -0.037], [0.172, -0.012], [0.164, 0.042], [0.126, 0.096], [0.066, 0.127], [0, 0.136]];
  const ctrl = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
  const curve = new THREE.CatmullRomCurve3(ctrl.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'catmullrom', 0.5);
  const M = 44;
  const pts = curve.getSpacedPoints(M).slice(0, M).map((p) => [p.x, p.y]);
  // outward normals of the outline
  const out = pts.map((p, i) => {
    const a = pts[(i + M - 1) % M], b = pts[(i + 1) % M];
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty);
    return [ty / l, -tx / l];
  });
  // rings: inset top, outline just below it, foot.   outline (x, y) lies on the pizza as (x, -y)
  const pos = [], normal = [], uv = [];
  const ring = (inset, y, up) => pts.forEach((p, i) => {
    const x = p[0] - out[i][0] * inset, z = -(p[1] - out[i][1] * inset);
    pos.push(x, y, z);
    const l = Math.hypot(out[i][0] * (1 - up), up, out[i][1] * (1 - up));
    normal.push((out[i][0] * (1 - up)) / l, up / l, (-out[i][1] * (1 - up)) / l);
    uv.push(p[0] / SPAN + 0.5, p[1] / SPAN + 0.5);
  });
  ring(BEVEL, H, 1); ring(0, H - BEVEL, 0.35); ring(0, ROOT, 0);
  const index = [];
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(p[0], -p[1])), [])) index.push(a, c, b);
  for (let k = 0; k < 2; k++) for (let i = 0; i < M; i++) {
    const a = k * M + i, b = k * M + ((i + 1) % M), c = a + M, d = b + M;
    index.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  attr(g, 'position', pos, 3); attr(g, 'normal', normal, 3); attr(g, 'uv', uv, 2);
  attr(g, 'color', new Float32Array(pos.length).fill(1), 3);
  g.setIndex(index);
  fixWinding(g);

  const map = canvasTexture(128, 128, (c, W) => {
    const X = (x) => (x / SPAN + 0.5) * W, Y = (y) => (0.5 - y / SPAN) * W;
    const trace = (list) => { c.beginPath(); list.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)))); c.closePath(); };
    c.fillStyle = '#c49a6c'; c.fillRect(0, 0, W, W); // what the sides pick up
    trace(pts); c.save(); c.clip();
    c.fillStyle = '#f6e6c8'; c.fillRect(0, 0, W, W);
    softSpot(c, X(0), Y(0.06), 46, 26, '255,246,226', 0.9, 0);
    softSpot(c, X(0), Y(-0.09), 14, 26, '255,246,226', 0.8, 0);
    // gills: dark crescents under the cap, either side of the stem
    for (const s of [-1, 1]) {
      trace([[0.05, -0.02], [0.1, -0.034], [0.15, -0.04], [0.17, -0.014], [0.14, 0.012], [0.09, 0.02], [0.048, 0.012]].map(([x, y]) => [x * s, y]));
      c.fillStyle = '#8a6244'; c.fill();
      c.strokeStyle = 'rgba(214,176,132,0.8)'; c.lineWidth = 1;
      for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(X(s * (0.06 + i * 0.02)), Y(0.018)); c.lineTo(X(s * (0.066 + i * 0.021)), Y(-0.038)); c.stroke(); }
    }
    c.restore();
    // skin: brown along the dome, tan round the stem
    c.lineJoin = 'round';
    trace(pts); c.strokeStyle = '#d9bd94'; c.lineWidth = 4; c.stroke();
    c.beginPath();
    pts.forEach(([x, y], i) => { if (y > -0.02 && Math.abs(x) > 0.02 || y > 0.03) { c.moveTo(X(x), Y(y)); const q = pts[(i + 1) % M]; if (q[1] > -0.03) c.lineTo(X(q[0]), Y(q[1])); } });
    c.strokeStyle = '#b07c4c'; c.lineWidth = 7; c.lineCap = 'round'; c.stroke();
  });
  const material = food({ roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3, map }, { bake: lin('#e6c79a'), lift: 0.1 });
  return entry(g, material, 0.18, H);
}

// Triangles of a part must face the way its normals point.
function fixWinding(g) {
  const p = g.attributes.position, nrm = g.attributes.normal, idx = g.index.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    a.fromBufferAttribute(p, idx[i]); b.fromBufferAttribute(p, idx[i + 1]); c.fromBufferAttribute(p, idx[i + 2]);
    n.subVectors(b, a).cross(c.sub(a));
    m.fromBufferAttribute(nrm, idx[i]).add(a.fromBufferAttribute(nrm, idx[i + 1])).add(b.fromBufferAttribute(nrm, idx[i + 2]));
    if (n.dot(m) < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
}

/** A ring swept round the y axis. outline(a) -> { r (outer), w (wall) }, section: [[t across the wall 0 inner..1 outer, y, pale]]. */
function ringGeometry(SEG, outline, section, tint) {
  const rows = section.length - 1, n = (rows + 1) * (SEG + 1);
  const pos = new Float32Array(n * 3), color = new Float32Array(n * 3), part = new Float32Array(n * 2);
  let o = 0;
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= SEG; j++) {
      const a = (j % SEG) / SEG * TAU;
      const { r, w } = outline(a);
      const rad = r - w * (1 - section[i][0]);
      pos.set([Math.cos(a) * rad, section[i][1], Math.sin(a) * rad], o * 3);
      color.set(tint(i, a), o * 3);
      part[o * 2 + 1] = section[i][2] || 0;
      o++;
    }
  }
  const g = new THREE.BufferGeometry();
  attr(g, 'position', pos, 3);
  attr(g, 'normal', gridNormals(pos, rows, SEG, { wrap: true, sign: -1 }), 3);
  attr(g, 'color', color, 3); attr(g, 'aPart', part, 2);
  g.setIndex(gridIndex(rows, SEG, true));
  return g;
}

/* ---- olive: a glossy dark ring ---- */
function olive() {
  const wob = ringNoise(81, [2, 3]);
  const skin = lin('#2a1524'), cut = lin('#4f2a42'), pale = lin('#7c4a60'), inside = lin('#34192b');
  const section = [[0.0, ROOT], [0.02, 0.045], [0.16, 0.066], [0.5, 0.072], [0.84, 0.064], [0.98, 0.04], [1, ROOT]];
  const shade = [inside, inside, pale, cut, cut, skin, skin];
  const g = ringGeometry(20, (a) => ({ r: 0.12 * (1 + 0.035 * wob(a)), w: 0.078 }), section, (i) => shade[i]);
  g.deleteAttribute('aPart');
  const material = food({ roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }, { bake: lin('#d9cfd4'), lift: 0.16 });
  return entry(g, material, 0.12, 0.07);
}

/* ---- bell pepper: a lobed ring; red, yellow and green take turns from piece to piece ---- */
function pepper() {
  const section = [[0, ROOT, 0.42], [0.04, 0.04, 0.42], [0.3, 0.056, 0.26], [0.7, 0.056, 0.2], [0.96, 0.04, 0], [1, ROOT, 0]];
  const outline = (a) => {
    const lobes = Math.cos(3 * a);
    return { r: 0.152 * (1 + 0.115 * lobes + 0.035 * Math.cos(6 * a + 0.6) + 0.02 * Math.cos(2 * a + 1)), w: 0.043 + 0.024 * Math.max(0, -lobes) ** 3 };
  };
  const white = [1, 1, 1], shade = [0.86, 0.84, 0.84];
  const g = ringGeometry(36, outline, section, (i) => (i === 0 || i === 5 ? shade : white));
  const material = food({ roughness: 0.24, clearcoat: 0.9, clearcoatRoughness: 0.1 }, { bake: lin('#e8cfc0'), palette: PEPPER_COLORS, lift: 0.12 });
  return entry(g, material, 0.18, 0.056);
}
const PEPPER_COLORS = ['#e3331d', '#ffc21f', '#4fa82e'];

/* ---- basil: a fat leaf, folded along its rib, quilted between the veins ---- */
function basil() {
  const ALONG = 16, ACROSS = 8, L = 0.4, W = 0.128;
  const n = (ALONG + 1) * (ACROSS + 1);
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), move = new Float32Array(n * 3);
  let o = 0;
  for (let i = 0; i <= ALONG; i++) {
    const s = i / ALONG;
    const w = W * Math.sin(Math.PI * s ** 0.75) ** 0.8;
    for (let j = 0; j <= ACROSS; j++) {
      let c = (j / ACROSS) * 2 - 1;
      const edge = j === 0 || j === ACROSS;
      if (j === 1 || j === ACROSS - 1) c *= 1.12; // room for the rolled edge
      const ac = Math.min(1, Math.abs(c));
      const vein = Math.abs(Math.sin(Math.PI * (s * 5.5 - ac * 1.3)));
      let y = 0.012 + 0.42 * (ac * w) ** 1.15 + 0.045 * s ** 3 + 0.018 * (1 - s) ** 3 + 0.018 * vein * (1 - ac ** 3) * Math.sin(Math.PI * s);
      if (edge) y -= 0.016 * Math.sin(Math.PI * s);
      pos.set([(s - 0.5) * L, y, c * w * (edge ? 0.97 : 1)], o * 3);
      uv.set([s, c * 0.5 + 0.5], o * 2);
      move.set([0, 0.03 * ac * ac * Math.sin(Math.PI * s) + 0.02 * s ** 4, -Math.sign(c) * 0.012 * ac], o * 3); // it wilts and curls
      o++;
    }
  }
  const g = new THREE.BufferGeometry();
  attr(g, 'position', pos, 3);
  attr(g, 'normal', gridNormals(pos, ALONG, ACROSS, { sign: -1 }), 3);
  attr(g, 'uv', uv, 2); attr(g, 'aMove', move, 3);
  attr(g, 'color', new Float32Array(n * 3).fill(1), 3);
  g.setIndex(gridIndex(ALONG, ACROSS, true));
  const map = canvasTexture(128, 128, (c, S) => {
    const grad = c.createLinearGradient(0, 0, 0, S);
    grad.addColorStop(0, '#3c9a2c'); grad.addColorStop(0.5, '#5cc43c'); grad.addColorStop(1, '#3c9a2c');
    c.fillStyle = grad; c.fillRect(0, 0, S, S);
    for (let k = 0; k < 6; k++) for (const side of [-1, 1]) softSpot(c, S * (0.18 + k * 0.14), S * (0.5 + side * 0.25), 9, 16, '44,132,40', 0.45, side * 0.5);
    c.strokeStyle = '#a4dc62'; c.lineCap = 'round';
    for (let k = 0; k < 6; k++) for (const side of [-1, 1]) {
      c.lineWidth = 2;
      c.beginPath(); c.moveTo(S * (0.1 + k * 0.14), S * 0.5);
      c.quadraticCurveTo(S * (0.2 + k * 0.14), S * (0.5 + side * 0.2), S * (0.3 + k * 0.14), S * (0.5 + side * 0.47));
      c.stroke();
    }
    c.strokeStyle = '#c0e87a'; c.lineWidth = 4.5;
    c.beginPath(); c.moveTo(0, S / 2); c.lineTo(S * 0.97, S / 2); c.stroke();
  });
  const material = food({ roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.2, map, side: THREE.DoubleSide }, { bake: lin('#c2d0a0'), move: true, lift: 0.14 });
  return entry(g, material, 0.2, 0.06);
}

export function createToppings() {
  return { pepperoni: pepperoni(), mushroom: mushroom(), olive: olive(), pepper: pepper(), basil: basil() };
}
