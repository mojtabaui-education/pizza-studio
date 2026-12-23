// The pizza box: cobalt tray, gum-pink lid. The name is drawn on the lid with canvas text, so Persian letters
// join and run right to left; the stamp is a second small picture that lands on it.
import * as THREE from 'three';
import { PALETTE, NAME_MAX, NAME_DEFAULT } from '../data.js';
import { rng } from '../clock.js';
import { TAU, lerp, clamp01 } from './lib.js';
import { plain, place, merged } from './build.js';

const SIZE = 2.6, TRAY = 0.36, CARD = 0.045;
const FONT = (px) => `800 ${px}px "Yekan Bakh", Tahoma, sans-serif`;
const card = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0, ...o });

function stampTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.translate(128, 128);
  g.strokeStyle = g.fillStyle = PALETTE.cobalt;
  g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 112, 0, TAU); g.stroke();
  g.lineWidth = 3.5; g.beginPath(); g.arc(0, 0, 96, 0, TAU); g.stroke();
  // a ring of dots, and a pizza in the middle
  for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU; g.beginPath(); g.arc(Math.cos(a) * 82, Math.sin(a) * 82, 3.4, 0, TAU); g.fill(); }
  g.lineWidth = 7; g.beginPath(); g.arc(0, 0, 58, 0, TAU); g.stroke();
  g.lineWidth = 4;
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI + 0.39; g.beginPath(); g.moveTo(Math.cos(a) * 58, Math.sin(a) * 58); g.lineTo(-Math.cos(a) * 58, -Math.sin(a) * 58); g.stroke(); }
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.39 + Math.PI / 8; g.beginPath(); g.arc(Math.cos(a) * 34, Math.sin(a) * 34, 7.5, 0, TAU); g.fill(); }
  // ink never takes evenly
  g.globalCompositeOperation = 'destination-out';
  const r = rng(19);
  for (let i = 0; i < 260; i++) { g.globalAlpha = 0.25 + r() * 0.6; g.beginPath(); g.arc((r() - 0.5) * 250, (r() - 0.5) * 250, 0.8 + r() * 2.2, 0, TAU); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createBox() {
  const object = new THREE.Group();
  object.name = 'box';
  const blue = card(PALETTE.cobalt), pink = card(PALETTE.gum);
  const box = (w, h, d, x, y, z) => plain(new THREE.BoxGeometry(w, h, d), place(x, y, z));
  const half = SIZE / 2;

  // tray: floor and four walls
  object.add(merged([
    box(SIZE, CARD, SIZE, 0, CARD / 2, 0),
    box(SIZE, TRAY, CARD, 0, TRAY / 2, half - CARD / 2), box(SIZE, TRAY, CARD, 0, TRAY / 2, -half + CARD / 2),
    box(CARD, TRAY, SIZE - CARD * 2, half - CARD / 2, TRAY / 2, 0), box(CARD, TRAY, SIZE - CARD * 2, -half + CARD / 2, TRAY / 2, 0),
  ], blue));

  // lid: hinged along the back edge; a top sheet and three flaps that hang over the tray
  const lid = new THREE.Group();
  lid.position.set(0, TRAY, -half);
  const over = SIZE + 0.07, flap = 0.15, mid = over / 2 - 0.035;
  lid.add(merged([
    box(over, CARD, over, 0, CARD / 2, mid),
    box(over, flap, CARD, 0, CARD - flap / 2, over - CARD / 2 - 0.035),
    box(CARD, flap, over - CARD, half + 0.035 - CARD / 2, CARD - flap / 2, (over - CARD) / 2 - 0.035),
    box(CARD, flap, over - CARD, -half - 0.035 + CARD / 2, CARD - flap / 2, (over - CARD) / 2 - 0.035),
  ], pink));

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  // the printed face and the paler inside are two flat sheets on the lid: one draw each, no shadow of their own
  const sheet = (size, material, up, y) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
    m.rotation.x = up ? -Math.PI / 2 : Math.PI / 2;
    m.position.set(0, y, mid);
    m.receiveShadow = true;
    lid.add(m);
    return m;
  };
  const lift = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 };
  sheet(over, card('#ffffff', { map, ...lift }), true, CARD + 0.0015);
  const inside = sheet(over - CARD * 2, card('#ffb6c2', { emissive: PALETTE.gum, emissiveIntensity: 0.28, ...lift }), false, -0.0015);
  inside.visible = false;

  const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), card('#ffffff', { map: stampTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  const REST = { x: 0.68, y: CARD + 0.004, z: mid + 0.64, turn: -0.26 };
  mark.rotation.set(-Math.PI / 2, 0, REST.turn);
  mark.visible = false;
  lid.add(mark);
  object.add(lid);

  let name = NAME_DEFAULT;
  function draw() {
    const g = canvas.getContext('2d'), S = 1024;
    g.fillStyle = PALETTE.gum; g.fillRect(0, 0, S, S);
    // a milk line round the lid
    g.strokeStyle = PALETTE.milk; g.lineWidth = 12;
    g.beginPath(); g.roundRect(64, 64, S - 128, S - 128, 70); g.stroke();
    g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (name) {
      let px = 168;
      g.font = FONT(px);
      const wide = g.measureText(name).width, room = S - 250;
      if (wide > room) { px = Math.max(56, Math.floor((px * room) / wide)); g.font = FONT(px); }
      g.fillStyle = PALETTE.ink;
      g.fillText(name, S / 2, S * 0.4);
      // a short cobalt rule under the name
      g.strokeStyle = PALETTE.cobalt; g.lineWidth = 12; g.lineCap = 'round';
      g.beginPath(); g.moveTo(S / 2 - 70, S * 0.4 + px * 0.72); g.lineTo(S / 2 + 70, S * 0.4 + px * 0.72); g.stroke();
    }
    map.needsUpdate = true;
  }
  draw();
  // Canvas text needs the face loaded; draw again when it is.
  if (typeof document !== 'undefined' && document.fonts?.load) {
    document.fonts.load(FONT(100), 'پیتزا').then(draw, () => {});
  }

  return {
    object,
    /** 0 shut, 1 thrown back. */
    setOpen(k) { lid.rotation.x = -k * 1.9; inside.visible = k > 0.01; },
    setName(text) {
      const next = [...String(text ?? '')].slice(0, NAME_MAX * 2).join('').trim() || NAME_DEFAULT; // a lid is never blank
      if (next === name) return;
      name = next;
      draw();
    },
    /** 0 nothing, 1 the mark is on the lid. On the way it comes down big and turning, like a stamp being slammed. */
    setStamp(k) {
      k = clamp01(k);
      mark.visible = k > 0.02;
      if (!mark.visible) return;
      const e = k * k;
      mark.material.opacity = Math.min(1, k * 2.2);
      mark.scale.setScalar(lerp(2.3, 1, e));
      mark.position.set(REST.x, REST.y + (1 - e) * 0.8, REST.z);
      mark.rotation.z = REST.turn + (1 - e) * 0.7;
    },
  };
}
