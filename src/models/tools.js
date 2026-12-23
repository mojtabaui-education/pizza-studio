// The peel that carries the pizza, and the wheel that cuts it.
import * as THREE from 'three';
import { PALETTE } from '../data.js';
import { TAU } from './lib.js';
import { slab, plain, place, merged, FLAT } from './build.js';

const matte = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, ...o });

/** Blade under the pizza at the origin, handle towards +z. top: height of the blade's upper face. */
export function createPeel() {
  const R = 1.98, THICK = 0.06;
  // a rounded square that narrows into the neck (drawn with the handle pointing down, then laid flat)
  const outline = [];
  for (let i = 0; i <= 56; i++) {
    const a = -Math.PI / 2 + 0.3 + (i / 56) * (TAU - 0.6);
    const c = Math.cos(a), s = Math.sin(a);
    outline.push([R * Math.sign(c) * Math.abs(c) ** 0.72, R * Math.sign(s) * Math.abs(s) ** 0.72]);
  }
  outline.push([-0.17, -2.42], [0.17, -2.42]);
  const object = new THREE.Group();
  object.name = 'peel';
  const blade = slab(outline, THICK, 0.022).map((g) => g.applyMatrix4(FLAT));
  // the handle: a flattened bar, and a pink grip at its end
  blade.push(plain(new THREE.CapsuleGeometry(0.15, 2.5, 5, 14), place(0, 0.055, 3.5, Math.PI / 2, 0, 0, 1, 1, 0.36)));
  object.add(merged(blade, matte(PALETTE.milk)));
  const grip = [
    plain(new THREE.CapsuleGeometry(0.19, 0.8, 5, 16), place(0, 0.082, 4.55, Math.PI / 2, 0, 0, 1, 1, 0.42)),
    plain(new THREE.TorusGeometry(0.17, 0.05, 8, 20), place(0, 0.06, 5.25, Math.PI / 2, 0, 0, 1, 1, 1)),
  ];
  object.add(merged(grip, matte(PALETTE.gum, { roughness: 0.8 })));
  return { object, top: THICK };
}

/** The pizza wheel, at rest on its blade and the end of its handle. About 1.8 long, centred on the origin. */
export function createCutter() {
  const cutter = new THREE.Group();
  cutter.name = 'cutter';
  const R = 0.44, AXLE = [-0.48, R, 0];
  const steel = new THREE.MeshPhysicalMaterial({ color: '#eef3f6', metalness: 0.75, roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.1 });
  const disc = new THREE.LatheGeometry([[0, -0.022], [0.3, -0.022], [0.4, -0.012], [R, 0], [0.4, 0.012], [0.3, 0.022], [0, 0.022]].map(([x, y]) => new THREE.Vector2(x, y)), 44);
  cutter.add(merged([plain(disc, place(...AXLE, Math.PI / 2))], steel));

  const cobalt = new THREE.MeshPhysicalMaterial({ color: PALETTE.cobalt, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  const pink = new THREE.MeshPhysicalMaterial({ color: PALETTE.gum, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  // the handle slopes down from the axle until its end touches the table
  const END = [0.84, 0.165], lean = Math.atan2(END[1] - AXLE[1], END[0] - AXLE[0]);
  const along = (t) => [AXLE[0] + (END[0] - AXLE[0]) * t, AXLE[1] + (END[1] - AXLE[1]) * t];
  const blue = [];
  for (const z of [-0.075, 0.075]) { // the fork that holds the wheel
    const [x, y] = along(0.21);
    blue.push(plain(new THREE.CapsuleGeometry(0.045, 0.62, 4, 10), place(x, y, z, 0, 0, lean + Math.PI / 2)));
  }
  const [gx, gy] = along(0.72);
  blue.push(plain(new THREE.CapsuleGeometry(0.15, 0.62, 6, 18), place(gx, gy, 0, 0, 0, lean + Math.PI / 2)));
  cutter.add(merged(blue, cobalt));
  const [cx, cy] = along(0.44);
  const rose = [
    plain(new THREE.CylinderGeometry(0.1, 0.1, 0.2, 18), place(...AXLE, Math.PI / 2)),
    plain(new THREE.TorusGeometry(0.15, 0.045, 8, 20), place(cx, cy, 0, 0, Math.PI / 2, 0).multiply(new THREE.Matrix4().makeRotationX(-lean))),
  ];
  cutter.add(merged(rose, pink));
  return cutter;
}
