// Shared by every model: small maths, grid surfaces, canvas textures and the food material.
import * as THREE from 'three';
import { rng } from '../clock.js';

export const TAU = Math.PI * 2;
export const lerp = (a, b, k) => a + (b - a) * k;
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Linear [r, g, b] of a hex colour: what vertex colours must hold. */
export const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
export const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/** Smooth wobble around a circle, about -1..1. */
export function ringNoise(seed, harmonics = [1, 2, 3, 5]) {
  const r = rng(seed);
  const parts = harmonics.map((h) => [h, r() * TAU, 0.45 + r() * 0.55]);
  const norm = parts.reduce((s, p) => s + p[2], 0) * 0.62;
  return (a) => parts.reduce((s, [h, ph, amp]) => s + amp * Math.sin(h * a + ph), 0) / norm;
}

/** Smooth 2D noise, about -1..1. */
export function fieldNoise(seed) {
  const r = rng(seed);
  const N = 64;
  const g = new Float32Array(N * N);
  for (let i = 0; i < g.length; i++) g[i] = r() * 2 - 1;
  const at = (x, y) => g[((y % N) + N) % N * N + (((x % N) + N) % N)];
  const one = (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    let fx = x - x0, fy = y - y0;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(at(x0, y0), at(x0 + 1, y0), fx), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), fx), fy);
  };
  return (x, y, octaves = 2) => {
    let s = 0, a = 1, f = 1, n = 0;
    for (let o = 0; o < octaves; o++) { s += one(x * f + o * 17.3, y * f - o * 9.1) * a; n += a; a *= 0.5; f *= 2.1; }
    return s / n;
  };
}

/* ---------- grid surfaces ---------- */

/** Triangle indices for a (rows + 1) x (cols + 1) vertex grid. */
export function gridIndex(rows, cols, flip = false) {
  const idx = [];
  const w = cols + 1;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  }
  return idx;
}

/**
 * Smooth normals of a grid of points, from its neighbours. wrap: the last column repeats the first
 * (wrapRows: the same for rows).
 * sign flips them. Rows that collapse to a point get `pole`.
 */
export function gridNormals(pos, rows, cols, { wrap = false, wrapRows = false, sign = 1, pole = [0, 1, 0] } = {}) {
  const w = cols + 1;
  const out = new Float32Array(pos.length);
  const P = (i, j, k) => pos[(i * w + j) * 3 + k];
  for (let i = 0; i <= rows; i++) {
    let i0 = Math.max(0, i - 1), i1 = Math.min(rows, i + 1);
    if (wrapRows) { if (i === 0) i0 = rows - 1; if (i === rows) i1 = 1; }
    for (let j = 0; j <= cols; j++) {
      let j0 = j - 1, j1 = j + 1;
      if (wrap) { if (j0 < 0) j0 = cols - 1; if (j1 > cols) j1 = 1; } else { j0 = Math.max(0, j0); j1 = Math.min(cols, j1); }
      const ux = P(i1, j, 0) - P(i0, j, 0), uy = P(i1, j, 1) - P(i0, j, 1), uz = P(i1, j, 2) - P(i0, j, 2);
      const vx = P(i, j1, 0) - P(i, j0, 0), vy = P(i, j1, 1) - P(i, j0, 1), vz = P(i, j1, 2) - P(i, j0, 2);
      let nx = (uy * vz - uz * vy) * sign, ny = (uz * vx - ux * vz) * sign, nz = (ux * vy - uy * vx) * sign;
      const l = Math.hypot(nx, ny, nz);
      const o = (i * w + j) * 3;
      if (l < 1e-9) { nx = pole[0]; ny = pole[1]; nz = pole[2]; } else { nx /= l; ny /= l; nz /= l; }
      out[o] = nx; out[o + 1] = ny; out[o + 2] = nz;
    }
  }
  return out;
}

/* ---------- canvas textures ---------- */

export function canvasTexture(w, h, draw, { repeatX = false, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeatX) t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** A soft round spot: radial gradient from rgba `inner` to transparent. rx, ry in px. */
export function softSpot(g, x, y, rx, ry, rgb, alpha, rot = 0, core = 0.15) {
  g.save();
  g.translate(x, y); g.rotate(rot); g.scale(rx, ry);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  grad.addColorStop(0, `rgba(${rgb},${alpha})`);
  grad.addColorStop(core, `rgba(${rgb},${alpha})`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

/* ---------- the food material ---------- */

// The slice lines are painted by every food material, so they cross dough, cheese and toppings alike.
// cuts.object carries the pizza's frame to here (see cuts.js).
export const CUT = { amount: { value: 0 }, frame: { value: new THREE.Matrix4() } };

const CUT_FRAG = /* glsl */`
  uniform float uCut;
  varying vec2 vCut;
  // 4 lines through the centre, drawn one after another from edge to edge
  float cutMask(vec2 p, float k) {
    float m = 0.0;
    for (int i = 0; i < 4; i++) {
      float a = 0.3927 + float(i) * 0.7854;
      vec2 d = vec2(cos(a), sin(a));
      float along = dot(p, d);
      float across = abs(p.x * d.y - p.y * d.x);
      float reach = clamp(k * 4.0 - float(i), 0.0, 1.0) * 4.2 - 2.1;
      float w = 0.02 + 0.006 * sin(along * 9.0 + float(i) * 2.0);
      m = max(m, (1.0 - smoothstep(w * 0.45, w, across)) * step(along, reach));
    }
    return m;
  }`;

/**
 * Glossy toy-food material.
 *   bake: 'attr'  -> vertex colour goes from `color` to `aBake` with setBake
 *         [r,g,b] -> vertex colour is multiplied by this (linear) when baked
 *   toast: texture multiplied in as the food bakes (uses uv)
 *   move:  aMove * bake is added to the position (pepperoni cups, leaves curl)
 *   palette: [hex, hex, hex]: colour picked per instance; aPart.x shifts it, aPart.y pales it
 *   glow:  aBake is light given off, times bake (the oven's inside)
 *   lift:  a little self-light, keeps the shadow side saturated
 *   vertex: { pars, normal, position } extra GLSL (the sauce's spiral)
 */
export function food(params = {}, opt = {}) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.2, ...params });
  const uBake = opt.uBake || { value: 0 };
  m.userData.uBake = uBake;
  const defs = [];
  if (opt.bake === 'attr') defs.push('FOOD_BAKE_ATTR');
  else if (Array.isArray(opt.bake)) defs.push('FOOD_BAKE_TINT');
  if (opt.toast) defs.push('FOOD_TOAST');
  if (opt.move) defs.push('FOOD_MOVE');
  if (opt.palette) defs.push('FOOD_PALETTE');
  if (opt.glow) defs.push('FOOD_GLOW');
  const head = defs.map((d) => `#define ${d}\n`).join('');
  const lift = (opt.lift ?? 0.07).toFixed(3);
  const extra = opt.vertex || {};
  const uniforms = { uBake, uCut: CUT.amount, uCutMat: CUT.frame, ...(opt.uniforms || {}) };
  if (opt.toast) uniforms.uToast = { value: opt.toast };
  if (Array.isArray(opt.bake)) uniforms.uBakeTint = { value: new THREE.Vector3(...opt.bake) };
  if (opt.palette) uniforms.uPalette = { value: opt.palette.map((h) => new THREE.Vector3(...lin(h))) };

  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', /* glsl */`#include <common>
        ${head}
        uniform float uBake;
        uniform mat4 uCutMat;
        varying vec2 vCut;
        #ifdef FOOD_BAKE_ATTR
          attribute vec3 aBake;
        #endif
        #ifdef FOOD_BAKE_TINT
          uniform vec3 uBakeTint;
        #endif
        #ifdef FOOD_GLOW
          attribute vec3 aBake;
          varying vec3 vGlow;
        #endif
        #ifdef FOOD_TOAST
          varying vec2 vToastUv;
        #endif
        #ifdef FOOD_MOVE
          attribute vec3 aMove;
        #endif
        #ifdef FOOD_PALETTE
          attribute vec2 aPart;
          uniform vec3 uPalette[3];
        #endif
        ${extra.pars || ''}`)
      .replace('#include <color_vertex>', /* glsl */`
        #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
          vColor = vec4( 1.0 );
        #endif
        #ifdef USE_COLOR
          vec3 foodColor = color.rgb;
          #ifdef FOOD_PALETTE
            int which = int( mod( float( gl_InstanceID ) + aPart.x, 3.0 ) );
            foodColor *= mix( uPalette[ which ], vec3( 1.0, 0.94, 0.72 ), aPart.y );
          #endif
          #ifdef FOOD_BAKE_ATTR
            foodColor = mix( foodColor, aBake, uBake );
          #endif
          #ifdef FOOD_BAKE_TINT
            foodColor *= mix( vec3( 1.0 ), uBakeTint, uBake );
          #endif
          vColor.rgb *= foodColor;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb *= instanceColor.rgb;
        #endif
        #ifdef FOOD_GLOW
          vGlow = aBake;
        #endif
        #ifdef FOOD_TOAST
          vToastUv = uv;
        #endif`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${extra.normal || ''}`)
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
        #ifdef FOOD_MOVE
          transformed += aMove * uBake;
        #endif
        ${extra.position || ''}`)
      .replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
        vec4 cutPos = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          cutPos = instanceMatrix * cutPos;
        #endif
        vCut = ( uCutMat * ( modelMatrix * cutPos ) ).xz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        ${head}
        uniform float uBake;
        #ifdef FOOD_TOAST
          uniform sampler2D uToast;
          varying vec2 vToastUv;
        #endif
        #ifdef FOOD_GLOW
          varying vec3 vGlow;
        #endif
        ${CUT_FRAG}`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        #ifdef FOOD_TOAST
          diffuseColor.rgb *= mix( vec3( 1.0 ), texture2D( uToast, vToastUv ).rgb, uBake );
        #endif
        if ( uCut > 0.0 ) diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.34, 0.2, 0.15 ), cutMask( vCut, uCut ) );`)
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * ${lift};
        #ifdef FOOD_GLOW
          totalEmissiveRadiance += vGlow * uBake;
        #endif`);
  };
  m.customProgramCacheKey = () => `food|${defs.join('|')}|${lift}|${extra.key || ''}`;
  return m;
}
