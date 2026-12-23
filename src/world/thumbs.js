// Small pictures of the choices, drawn with the real models in the app's own renderer.
import * as THREE from 'three';
import { rng } from '../clock.js';

const SETUP = {
  dough: { el: 38, span: 4.0, y: 0.15 },
  sauce: { el: 48, span: 4.0, y: 0.15 },
  cheese: { el: 48, span: 4.0, y: 0.15 },
  toppings: { el: 52, span: 0, y: 0 },
};

export function createThumbs(models, stage, pizza) {
  const cache = new Map();
  let scene, camera;

  function studio() {
    scene = new THREE.Scene();
    scene.environment = stage.env;
    scene.environmentIntensity = 0.6;
    const key = new THREE.DirectionalLight('#ffe2b8', 2.6);
    key.position.set(-5.4, 7.6, 3);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(512);
    key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, { left: -2.3, right: 2.3, top: 2.3, bottom: -2.3, near: 1, far: 20 });
    const rim = new THREE.DirectionalLight('#9cc4ff', 1.6);
    rim.position.set(4.6, 3.6, -6.2);
    scene.add(key, rim, new THREE.HemisphereLight('#f4fbff', '#c9b9c4', 0.6));
    camera = new THREE.PerspectiveCamera(22, 1, 0.1, 60);
  }

  // Borrow the live objects; pizza.draw() afterwards sets them back to what the scene needs.
  const borrow = (object, y = 0, r = 1) => {
    const { parent } = object;
    const keep = { p: object.position.clone(), s: object.scale.clone(), v: object.visible };
    object.position.set(0, y, 0); object.scale.set(r, 1, r); object.visible = true;
    scene.add(object);
    return () => { parent.add(object); object.position.copy(keep.p); object.scale.copy(keep.s); object.visible = keep.v; };
  };
  const base = (id) => { const d = models.dough[id]; d.setGrow(1); d.setBake(0); return borrow(d.object); };

  function heap({ geometry, material }, spots, colors) {
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
    mesh.castShadow = mesh.receiveShadow = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    spots.forEach(({ p, turn = 0, tip = 0, s = 1, tint = 0 }, i) => {
      q.setFromEuler(new THREE.Euler(tip, turn, 0, 'YXZ'));
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(...p), q, new THREE.Vector3(s, s, s)));
      if (colors) mesh.setColorAt(i, c.set(colors[Math.floor(tint * colors.length)]));
    });
    scene.add(mesh);
    return () => { scene.remove(mesh); mesh.dispose(); };
  }

  const build = {
    dough: (id) => [base(id)],
    sauce: (id) => {
      const s = models.sauce[id], d = models.dough.classic;
      s.setSpread(1); s.setBake(0);
      return [base('classic'), borrow(s.object, d.top, d.inner)];
    },
    cheese: (id) => {
      const d = models.dough.classic, sauce = models.sauce.tomato, rand = rng(5);
      sauce.setSpread(1); sauce.setBake(0); // pale cheese needs something dark to lie on
      const spots = Array.from({ length: 190 }, (_, i) => {
        const r = Math.sqrt((i + 0.5) / 190) * d.inner * 0.95, a = i * 2.39996;
        return { p: [r * Math.cos(a), d.top + sauce.height + 0.01 + rand() * 0.08, r * Math.sin(a)], turn: rand() * 6.3, tip: (rand() - 0.5) * 0.6, s: 1.25, tint: rand() };
      });
      return [base('classic'), borrow(sauce.object, d.top, d.inner), heap(models.cheese[id].shred, spots, models.cheese[id].shred.colors)];
    },
    toppings: (id) => {
      const t = models.toppings[id], r = t.size;
      t.setBake(0);
      return [heap(t, [
        { p: [-r * 0.72, 0, -r * 0.5], turn: 0.4 },
        { p: [r * 0.8, 0, -r * 0.35], turn: 2.3 },
        { p: [0, t.height * 0.9, r * 0.62], turn: -0.5, tip: 0.16 },
      ])];
    },
  };

  return function thumb(kind, id, size = 144) {
    if (!build[kind] || !(kind === 'toppings' ? models.toppings[id] : models[kind][id])) return '';
    const key = `${kind}/${id}/${size}`;
    if (cache.has(key)) return cache.get(key);
    if (!scene) studio();
    const undo = build[kind](id);
    const set = SETUP[kind];
    const span = set.span || models.toppings[id].size * 3.6;
    const el = THREE.MathUtils.degToRad(set.el), dist = span / 2 / Math.tan(THREE.MathUtils.degToRad(11));
    const y = kind === 'toppings' ? models.toppings[id].height : set.y;
    camera.position.set(0, y + dist * Math.sin(el), dist * Math.cos(el));
    camera.lookAt(0, y, 0);
    const url = photograph(stage.renderer, scene, camera, Math.round(size));
    undo.reverse().forEach((fn) => fn());
    pizza.draw();
    cache.set(key, url);
    return url;
  };
}

// Render targets hold linear light, so tone curve and sRGB are done here.
function photograph(renderer, scene, camera, size) {
  const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, samples: 4 });
  const clear = new THREE.Color(), alpha = renderer.getClearAlpha();
  renderer.getClearColor(clear);
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(rt);
  renderer.clear();
  renderer.render(scene, camera);
  const raw = new Uint16Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, raw);
  renderer.setRenderTarget(null);
  renderer.setClearColor(clear, alpha);
  rt.dispose();

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const img = g.createImageData(size, size);
  const half = THREE.DataUtils.fromHalfFloat;
  const srgb = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = ((size - 1 - y) * size + x) * 4, to = (y * size + x) * 4;
      const a = Math.min(1, half(raw[from + 3]));
      if (a <= 0) continue;
      const rgb = neutral(half(raw[from]) / a, half(raw[from + 1]) / a, half(raw[from + 2]) / a);
      for (let i = 0; i < 3; i++) img.data[to + i] = srgb(Math.min(1, Math.max(0, rgb[i])));
      img.data[to + 3] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

// Khronos PBR Neutral, as in three's NeutralToneMapping.
function neutral(r, g, b) {
  const start = 0.8 - 0.04, desat = 0.15;
  const x = Math.min(r, g, b);
  const offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  r -= offset; g -= offset; b -= offset;
  const peak = Math.max(r, g, b);
  if (peak < start) return [r, g, b];
  const d = 1 - start;
  const now = 1 - (d * d) / (peak + d - start);
  const k = now / peak, w = 1 - 1 / (desat * (peak - now) + 1);
  return [r, g, b].map((v) => v * k * (1 - w) + now * w);
}
