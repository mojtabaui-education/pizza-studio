// The set: board, table, blurred props, light and camera.
//
// Two scenes share one camera:
//   bg   - table and props. Drawn small, blurred, and only when the camera moves.
//   main - board and food. Drawn sharp on top, with a see-through floor that catches shadow.
// That gives a shallow depth of field for the price of one small extra pass.
import * as THREE from 'three';
import { ease, tween } from '../clock.js';
import { createBackdrop } from './backdrop.js';
import { createBoard, BOARD } from './board.js';
import { dressTable } from './props.js';

export { BOARD };

const KEY = { color: '#ffe2b8', intensity: 2.7, pos: [-5.4, 7.6, 3.0] };
const RIM = { color: '#9cc4ff', intensity: 2.1, pos: [4.6, 3.6, -6.2] };

// el: camera height in degrees. w / d / h: size of the thing to keep in frame (world units).
export const POSES = {
  dough: { el: 35, az: 0, w: 4.75, d: 4.5, h: 0.9, y: 0.3 },
  sauce: { el: 68, az: 0, w: 4.75, d: 4.6, h: 0.6, y: 0.25 },
  cheese: { el: 68, az: 0, w: 4.2, d: 4.1, h: 0.6, y: 0.25 },
  toppings: { el: 78, az: 0, w: 4.45, d: 4.4, h: 0.4, y: 0.25 },
  bake: { el: 20, az: 0, w: 5.2, d: 4.4, h: 3.2, y: 1.3, z: -3.2 },
  reveal: { el: 40, az: 0, w: 3.7, d: 3.6, h: 0.5, y: 0.3 },
  name: { el: 33, az: 0, w: 6.8, d: 5.4, h: 2, y: 0.5 },
  done: { el: 38, az: 0, w: 6.4, d: 5.4, h: 1.4, y: 0.4 },
};

export function createStage(canvas, { maxDpr = 2, fixedDpr = 0, reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.autoClear = false;

  const camera = new THREE.PerspectiveCamera(28, 1, 0.5, 80);
  const env = softboxes(renderer);
  const main = new THREE.Scene();
  const bg = new THREE.Scene();
  main.environment = bg.environment = env;
  main.environmentIntensity = 0.5;
  bg.environmentIntensity = 0.5;

  const lights = lightRig(main, { size: 1024, range: 3.4 });
  const bgLights = lightRig(bg, { size: 1024, range: 9 });
  bgLights.key.shadow.autoUpdate = false; // props stand still: one shadow render is enough
  bgLights.key.shadow.needsUpdate = true;

  /* ---- main: board and shadow catcher ---- */
  const turntable = new THREE.Group(); // board + food; the user spins this
  const food = new THREE.Group(); // y = 0 here is the top face of the board
  food.position.y = BOARD.top;
  turntable.add(createBoard(), food);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ color: '#1d3a66', opacity: 0.38 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const contact = contactShadow(BOARD.radius);
  main.add(turntable, floor, contact);

  /* ---- background: table and props ---- */
  const props = dressTable(bg);
  const backdrop = createBackdrop(renderer, bg, camera);
  main.add(backdrop.quad);

  /* ---- camera ---- */
  const view = { W: 1, H: 1, rect: { x: 0, y: 0, w: 1, h: 1 } };
  const cam = { ...POSES.dough, z: 0, x: 0 };
  let move = null;
  let bgDirty = true;
  let dirty = true;

  function placeCamera() {
    const { W, H, rect: r } = view;
    const el = THREE.MathUtils.degToRad(cam.el);
    const needH = cam.d * Math.sin(el) + cam.h * Math.cos(el);
    const ppu = Math.min(r.w / cam.w, (r.h * 0.96) / needH);
    const dist = H / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * ppu);
    const az = THREE.MathUtils.degToRad(cam.az);
    camera.position.set(cam.x + dist * Math.cos(el) * Math.sin(az), cam.y + dist * Math.sin(el), cam.z + dist * Math.cos(el) * Math.cos(az));
    camera.lookAt(cam.x, cam.y, cam.z);
    camera.aspect = W / H;
    camera.setViewOffset(W, H, W / 2 - (r.x + r.w / 2), H / 2 - (r.y + r.h / 2), W, H);
    camera.updateProjectionMatrix();
    bg.fog.near = dist * 1.75;
    bg.fog.far = dist * 4.5;
    dirty = bgDirty = true;
  }

  /** Glide to a named pose (or a pose object). dur 0 jumps. */
  function setPose(pose, dur = 0.9) {
    const to = { x: 0, z: 0, ...(typeof pose === 'string' ? POSES[pose] : pose) };
    move?.stop();
    const from = { ...cam };
    const apply = (k) => { for (const key in to) cam[key] = from[key] + (to[key] - from[key]) * k; placeCamera(); };
    if (reduced) dur = Math.min(dur, 0.15);
    if (dur <= 0) { apply(1); return Promise.resolve(); }
    return new Promise((done) => { move = tween({ dur, ease: ease.inOut, update: apply, done }); });
  }

  /** W, H: canvas size in CSS px. rect: the part of it that the UI leaves free. */
  function resize(W, H, rect = { x: 0, y: 0, w: W, h: H }) {
    Object.assign(view, { W, H, rect });
    const dpr = fixedDpr || Math.min(window.devicePixelRatio || 1, maxDpr) * quality.scale;
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    backdrop.resize(W, H, dpr);
    placeCamera();
  }

  /** Move a prop into the sharp scene (so food can pass behind it), or back. */
  function setSharp(object, sharp) {
    (sharp ? main : bg).add(object);
    bgLights.key.shadow.needsUpdate = true;
    dirty = bgDirty = true;
  }
  /** 1 = props fully blurred, 0 = sharp. */
  function setBlur(k) { backdrop.setBlur(k); dirty = bgDirty = true; }
  /** Half-width of the sharp scene's shadow area, and its centre on z. */
  function setShadowArea(range, z = 0) {
    const c = lights.key.shadow.camera;
    c.left = c.bottom = -range; c.right = c.top = range;
    c.updateProjectionMatrix();
    lights.key.target.position.z = z;
    lights.key.position.z = KEY.pos[2] + z;
    dirty = true;
  }

  /* ---- quality: trade resolution for frame rate on slow phones ---- */
  const quality = { scale: 1, slow: 0, ema: 1 / 60 };
  function watch(dt) {
    if (fixedDpr || dt > 0.2) return;
    quality.ema += (dt - quality.ema) * 0.08;
    quality.slow = quality.ema > 1 / 45 ? quality.slow + 1 : 0;
    if (quality.slow > 40 && quality.scale > 0.6) {
      quality.scale -= 0.2; quality.slow = 0; quality.ema = 1 / 60;
      resize(view.W, view.H, view.rect);
    }
  }

  /** Draw if something changed. Returns whether it drew. */
  function render(force = false) {
    if (!dirty && !force) return false;
    if (bgDirty) backdrop.draw();
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(main, camera);
    dirty = bgDirty = false;
    return true;
  }

  return {
    renderer, camera, main, bg, env, turntable, food, contact, props, lights, view, quality,
    setPose, resize, setSharp, setBlur, setShadowArea, watch, render,
    invalidate(background = false) { dirty = true; if (background) bgDirty = true; },
    refreshPropShadows() { bgLights.key.shadow.needsUpdate = true; dirty = bgDirty = true; },
  };
}

function lightRig(scene, { size, range }) {
  const key = new THREE.DirectionalLight(KEY.color, KEY.intensity);
  key.position.set(...KEY.pos);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(size);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  Object.assign(key.shadow.camera, { left: -range, right: range, top: range, bottom: -range, near: 0.5, far: 26 });
  const rim = new THREE.DirectionalLight(RIM.color, RIM.intensity);
  rim.position.set(...RIM.pos);
  const fill = new THREE.HemisphereLight('#f4fbff', '#c9b9c4', 0.55);
  scene.add(key, key.target, rim, fill);
  return { key, rim, fill };
}

// A window on the left, a cool strip behind: the long clean highlights of glossy toys.
function softboxes(renderer) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.BoxGeometry(24, 14, 24), new THREE.MeshBasicMaterial({ color: '#8fa9b3', side: THREE.BackSide })));
  const panel = (w, h, color, k, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(3.4, 4.6, '#ffedd2', 9, [-7.5, 6, 2.2]);
  panel(3.4, 4.6, '#ffedd2', 9, [-5.6, 6.6, -2.6]);
  panel(8, 5, '#fff6ea', 1.6, [2, 6.8, 2]);
  panel(2.4, 7, '#b6d2ff', 6, [8, 3, -7]);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  return tex;
}

function contactShadow(radius) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const span = radius * 1.2; // half-width of the plane
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  const at = (r) => Math.min(1, r / span);
  grad.addColorStop(0, 'rgba(22,42,84,.6)');
  grad.addColorStop(at(radius * 0.95), 'rgba(22,42,84,.6)');
  grad.addColorStop(at(radius * 1.015), 'rgba(22,42,84,.3)');
  grad.addColorStop(at(radius * 1.07), 'rgba(22,42,84,.09)');
  grad.addColorStop(1, 'rgba(22,42,84,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(span * 2, span * 2), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.004;
  return m;
}
