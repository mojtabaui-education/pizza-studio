// Builders for the hard things (oven, peel, cutter, box): outlines swept and capped into solid shapes.
// Outlines are lists of [x, y] going anticlockwise; z comes towards the viewer.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gridIndex, gridNormals } from './lib.js';

/** Outward normals of an outline. */
export const outward = (pts, closed = true) => pts.map((p, i) => {
  const n = pts.length;
  const a = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
  const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
  return [ty / l, -tx / l];
});
export const inset = (pts, nrm, d) => pts.map((p, i) => [p[0] - nrm[i][0] * d, p[1] - nrm[i][1] * d]);
export const at = (pts, z) => pts.map(([x, y]) => [x, y, z]);

/**
 * Skin over rings of [x, y, z] points. With rings that run away from the viewer (-z) the skin faces outwards;
 * flip turns it round (rings that come towards the viewer, or the inside of a tunnel).
 */
export function loft(rings, { flip = false, closed = true } = {}) {
  const cols = rings[0].length - (closed ? 0 : 1), rows = rings.length - 1;
  const pos = new Float32Array((rows + 1) * (cols + 1) * 3);
  let o = 0;
  for (const ring of rings) for (let j = 0; j <= cols; j++) { pos.set(ring[closed ? j % ring.length : j], o); o += 3; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(gridNormals(pos, rows, cols, { wrap: closed, sign: flip ? -1 : 1 }), 3));
  g.setIndex(gridIndex(rows, cols, flip));
  return g;
}

/** A flat face over an outline (with holes) at depth z, looking towards the viewer, or away with back. */
export function cap(outline, z, { holes = [], back = false } = {}) {
  const v2 = (list) => list.map(([x, y]) => new THREE.Vector2(x, y));
  const all = [outline, ...holes].flat();
  const pos = new Float32Array(all.length * 3), normal = new Float32Array(all.length * 3);
  all.forEach(([x, y], i) => { pos.set([x, y, z], i * 3); normal[i * 3 + 2] = back ? -1 : 1; });
  const index = [];
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v2(outline), holes.map(v2))) {
    const ccw = (all[b][0] - all[a][0]) * (all[c][1] - all[a][1]) - (all[b][1] - all[a][1]) * (all[c][0] - all[a][0]) > 0;
    if (ccw !== back) index.push(a, b, c); else index.push(a, c, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}

/** A slab with a rounded front edge: back at z = 0, front at z = thick. Returns parts for merged(). */
export function slab(outline, thick, bevel, { back = true } = {}) {
  const nrm = outward(outline);
  const parts = [
    cap(inset(outline, nrm, bevel), thick),
    loft([at(outline, 0), at(outline, thick - bevel), at(inset(outline, nrm, bevel * 0.3), thick - bevel * 0.3), at(inset(outline, nrm, bevel), thick)], { flip: true }),
  ];
  if (back) parts.push(cap(outline, 0, { back: true }));
  return parts;
}

/** A three.js primitive made ready for merging, moved by matrix m. */
export const plain = (g, m) => { g.deleteAttribute('uv'); if (m) g.applyMatrix4(m); return g; };
export const place = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
/** Lay parts built upright (x, y, z) flat on the ground: y becomes -z, thickness becomes height. */
export const FLAT = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

/** One mesh from several parts of the same material. */
export function merged(parts, material, shadow = true) {
  const m = new THREE.Mesh(parts.length > 1 ? mergeGeometries(parts) : parts[0], material);
  m.castShadow = m.receiveShadow = shadow;
  return m;
}
