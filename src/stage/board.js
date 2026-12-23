// The vessel: a round lacquered board, gum pink on a milk-white body.
import * as THREE from 'three';
import { PALETTE } from '../data.js';

export const BOARD = { radius: 2.2, top: 0.24, face: 2.02 }; // face: usable flat radius

export function createBoard() {
  const { radius: R, top: T, face: F } = BOARD;
  const g = new THREE.Group();
  const lathe = (pts, mat) => {
    const curve = new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const m = new THREE.Mesh(new THREE.LatheGeometry(curve.getPoints(pts.length * 5), 160), mat);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  };
  // body: from the foot, round the edge, to the lip
  lathe([[R - 0.22, 0], [R - 0.08, 0.02], [R, 0.1], [R, 0.18], [R - 0.05, 0.255], [R - 0.12, 0.268], [F - 0.01, 0.235]],
    new THREE.MeshPhysicalMaterial({ color: PALETTE.milk, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.18, side: THREE.DoubleSide }));
  const face = new THREE.Mesh(new THREE.CircleGeometry(F, 160),
    new THREE.MeshPhysicalMaterial({ color: PALETTE.gum, roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.28 }));
  face.rotation.x = -Math.PI / 2;
  face.position.y = T;
  face.receiveShadow = true;
  g.add(face);
  // a turned groove: gives the face an edge to catch the light
  const groove = new THREE.Mesh(new THREE.RingGeometry(F - 0.1, F - 0.07, 160), new THREE.MeshStandardMaterial({ color: '#e8748b', roughness: 0.7 }));
  groove.rotation.x = -Math.PI / 2;
  groove.position.y = T + 0.002;
  groove.receiveShadow = true;
  g.add(groove);
  return g;
}
