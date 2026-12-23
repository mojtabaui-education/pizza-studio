// The play table and the few things left on it. All of it is seen out of focus.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE } from '../data.js';

const glaze = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15, ...o });

export function dressTable(scene) {
  scene.background = new THREE.Color(PALETTE.ice);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ color: '#a9cfd8', roughness: 0.95, envMapIntensity: 0.7 }));
  table.rotation.x = -Math.PI / 2;
  table.receiveShadow = true;
  scene.add(table, windowLight());
  scene.fog = new THREE.Fog(PALETTE.ice, 22, 46);

  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const group = (x, z, ry = 0) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = ry;
    scene.add(g);
    return g;
  };

  // Stand-in oven. The models phase replaces it through stage.props.oven.
  const oven = group(0.75, -5.1, -0.14);
  oven.scale.setScalar(0.74);
  {
    const blue = glaze(PALETTE.cobalt);
    add(oven, new RoundedBoxGeometry(3.6, 2.9, 2.6, 6, 0.7), blue, 0, 1.6, 0);
    add(oven, new THREE.CylinderGeometry(0.3, 0.34, 0.9, 32), blue, 0.85, 3.3, -0.3);
    add(oven, new THREE.TorusGeometry(0.33, 0.1, 16, 32), glaze(PALETTE.gum), 0.85, 3.75, -0.3).rotation.x = Math.PI / 2;
    const arch = (w, h) => {
      const s = new THREE.Shape();
      s.moveTo(-w, 0); s.lineTo(-w, h - w); s.absarc(0, h - w, w, Math.PI, 0, true); s.lineTo(w, 0); s.closePath();
      return s;
    };
    const frame = arch(1.12, 1.62);
    frame.holes.push(arch(0.9, 1.4));
    add(oven, new THREE.ExtrudeGeometry(frame, { depth: 0.16, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 4, curveSegments: 24 }), glaze(PALETTE.milk), 0, 0.5, 1.24);
    add(oven, new THREE.ShapeGeometry(arch(0.95, 1.45), 24), new THREE.MeshStandardMaterial({ color: '#3a1f2a', emissive: '#ff7a2e', emissiveIntensity: 0.35, roughness: 1 }), 0, 0.5, 1.315);
    for (const x of [-1.2, 1.2]) for (const z of [-0.7, 0.7]) add(oven, new THREE.SphereGeometry(0.26, 20, 14), glaze(PALETTE.milk), x, 0.2, z);
  }

  // rolling pin
  const pin = group(-2.15, -3.35, 0.7);
  {
    const body = add(pin, new THREE.CapsuleGeometry(0.36, 2.1, 8, 28), glaze(PALETTE.milk), 0, 0.36, 0);
    body.rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) add(pin, new THREE.CapsuleGeometry(0.15, 0.42, 8, 20), glaze(PALETTE.gum), s * 1.68, 0.36, 0).rotation.z = Math.PI / 2;
  }

  // flour shaker
  const shaker = group(2.5, -2.75, 0.3);
  shaker.scale.setScalar(0.8);
  add(shaker, new THREE.CylinderGeometry(0.46, 0.52, 1.05, 36), glaze(PALETTE.milk), 0, 0.53, 0);
  add(shaker, new THREE.SphereGeometry(0.47, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glaze('#f2b93b'), 0, 1.05, 0);

  // two cherry tomatoes, close to the lens
  const tomatoes = group(-2.1, 2.55);
  add(tomatoes, new THREE.SphereGeometry(0.42, 32, 24), glaze('#e5392b', { roughness: 0.2 }), 0, 0.4, 0);
  add(tomatoes, new THREE.SphereGeometry(0.36, 32, 24), glaze('#ee4a30', { roughness: 0.2 }), 0.42, 0.34, 0.72);

  return { oven, pin, shaker, tomatoes, table };
}

// Late-morning sun through a four-pane window, lying across the table.
function windowLight() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.filter = 'blur(4px)';
  g.fillStyle = '#fff';
  for (const x of [30, 140]) for (const y of [24, 138]) g.fillRect(x, y, 86, 94);
  const map = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ alphaMap: map, color: '#ffe9c4', transparent: true, opacity: 0.5, depthWrite: false }));
  // sheared, as light from the left falls
  m.matrixAutoUpdate = false;
  m.matrix.set(6.2, 2.4, 0, -0.5, 0, 0, 1, 0.01, 1.7, -8.2, 0, -0.4, 0, 0, 0, 1);
  return m;
}
