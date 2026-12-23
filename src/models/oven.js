// The toy oven: a cobalt enamel loaf on four feet, a milk-white arch, a drop-down door with a window,
// a chimney with a gum-pink ring, and a real hollow inside that glows.
// Origin: on the floor, at the centre of the front face. It reaches back along -z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { outward, inset, at, loft, cap, slab, plain, place, merged } from './build.js';
import { PALETTE } from '../data.js';
import { lerp, smooth, lin, mix3, canvasTexture, food } from './lib.js';

const W = 5.2, TOP = 3.15, BASE = 0.2, D = 4.7; // body
const MOUTH = { width: 4.2, height: 1.5, y: 0.6, z: 0 }; // the sill must stay above the rounded bottom edge of the face
const LEG = 0.62; // straight part of the mouth's sides; the rest is the arch
const DEEP = 4.32; // how far in the hollow goes
const EDGE = 0.3; // rounding of the body's front and back edges

const glaze = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.33, clearcoat: 0.85, clearcoatRoughness: 0.14, ...o });

/* ---- outlines, as lists of [x, y] going anticlockwise ---- */

// The body seen from the front: small corners below, big ones above.
function loaf() {
  const pts = [];
  const hw = W / 2, rb = 0.36, rt = 1.25;
  const arc = (cx, cy, r, a0, a1, n) => { for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  const line = (x0, y0, x1, y1, n) => { for (let i = 1; i < n; i++) pts.push([lerp(x0, x1, i / n), lerp(y0, y1, i / n)]); };
  arc(hw - rb, BASE + rb, rb, -Math.PI / 2, 0, 6);
  line(hw, BASE + rb, hw, TOP - rt, 4);
  arc(hw - rt, TOP - rt, rt, 0, Math.PI / 2, 14);
  line(hw - rt, TOP, -(hw - rt), TOP, 5);
  arc(-(hw - rt), TOP - rt, rt, Math.PI / 2, Math.PI, 14);
  line(-hw, TOP - rt, -hw, BASE + rb, 4);
  arc(-(hw - rb), BASE + rb, rb, Math.PI, Math.PI * 1.5, 6);
  line(-(hw - rb), BASE, hw - rb, BASE, 6);
  return pts;
}

// The mouth: flat sill, straight sides, a low arch. shrink pulls it in (the door); open leaves out the sill.
function arch({ shrink = 0, y0 = MOUTH.y, open = false } = {}) {
  const hw = MOUTH.width / 2 - shrink, leg = LEG, ry = MOUTH.height - LEG - shrink;
  const pts = [];
  if (!open) for (let i = 0; i < 6; i++) pts.push([lerp(-hw, hw, i / 6), y0]);
  pts.push([hw, y0], [hw, y0 + leg * 0.5]);
  for (let i = 0; i <= 28; i++) { const a = (i / 28) * Math.PI; pts.push([Math.cos(a) * hw, y0 + leg + Math.sin(a) * ry]); }
  pts.push([-hw, y0 + leg * 0.5]);
  if (open) pts.push([-hw, y0]);
  return pts;
}

export function createOven() {
  const object = new THREE.Group();
  object.name = 'oven';
  const cobalt = glaze(PALETTE.cobalt), milk = glaze(PALETTE.milk), pink = glaze(PALETTE.gum);

  /* ---- body: shell, face with the mouth cut out, back ---- */
  const body = loaf(), bodyN = outward(body);
  const shell = [];
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; shell.push(at(inset(body, bodyN, EDGE * (1 - Math.sin(a))), -EDGE * (1 - Math.cos(a)))); }
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; shell.push(at(inset(body, bodyN, EDGE * (1 - Math.cos(a))), -(D - EDGE) - EDGE * Math.sin(a))); }
  const face = inset(body, bodyN, EDGE);
  const blue = [
    loft(shell),
    cap(face, 0, { holes: [arch()] }),
    cap(face, -D, { back: true }),
  ];
  // chimney: a stout pipe, flared at the lip
  const pipe = new THREE.LatheGeometry([[0.36, 0], [0.34, 0.55], [0.35, 0.7], [0.42, 0.8], [0.42, 0.9], [0.3, 0.9], [0.28, 0.6]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
  blue.push(plain(pipe, place(1.45, TOP - 0.16, -1.35)));
  object.add(merged(blue, cobalt));

  /* ---- milk: the arch round the mouth, feet, a dial ---- */
  const path = arch({ open: true, y0: MOUTH.y - 0.1 }), pathN = outward(path, false);
  const frame = [];
  for (let k = 0; k <= 7; k++) {
    const t = (k / 7) * Math.PI;
    const off = 0.115 - 0.145 * Math.cos(t), out = 0.17 * Math.sin(t) ** 0.8;
    frame.push(path.map((p, i) => {
      const end = Math.min(1, Math.min(i, path.length - 1 - i) / 1.2); // the two feet of the arch close up
      return [p[0] + pathN[i][0] * lerp(0.1, off, end), p[1] + pathN[i][1] * lerp(0.1, off, end), out * end];
    }));
  }
  const white = [loft(frame, { closed: false })];
  for (const x of [-1.95, 1.95]) for (const z of [-0.7, -D + 0.7]) white.push(plain(new THREE.SphereGeometry(0.3, 16, 10), place(x, 0.24, z, 0, 0, 0, 1, 0.85, 1)));
  white.push(plain(new THREE.CylinderGeometry(0.27, 0.3, 0.12, 28), place(0, 2.64, 0.05, Math.PI / 2)));
  object.add(merged(white, milk));

  /* ---- pink: chimney ring, knobs, the dial's hand ---- */
  const rose = [plain(new THREE.TorusGeometry(0.43, 0.115, 10, 28), place(1.45, TOP + 0.72, -1.35, Math.PI / 2))];
  for (const x of [-0.82, 0.82]) rose.push(plain(new THREE.CylinderGeometry(0.15, 0.17, 0.16, 22), place(x, 2.6, 0.07, Math.PI / 2)));
  rose.push(plain(new THREE.CapsuleGeometry(0.035, 0.2, 3, 8), place(0.05, 2.7, 0.125, 0, 0, -0.7)));
  object.add(merged(rose, pink));

  /* ---- the hollow: a tunnel the shape of the mouth, lit from within ---- */
  const hole = arch();
  const steps = [0.02, -0.5, -1.4, -2.6, -3.7, -DEEP];
  const tunnel = loft(steps.map((z) => at(hole, z)), { flip: true });
  const back = cap(hole, -DEEP);
  const lining = mergeGeometries([tunnel, back]);
  {
    const p = lining.attributes.position, n = p.count;
    const color = new Float32Array(n * 3), glow = new Float32Array(n * 3);
    const dark = lin('#4a2a36'), soot = lin('#2c1a26'), ember = lin('#ff5a14'), hot = lin('#ffb245');
    for (let i = 0; i < n; i++) {
      const depth = smooth(0, -DEEP, p.getZ(i)), low = 1 - smooth(MOUTH.y, MOUTH.y + MOUTH.height, p.getY(i));
      color.set(mix3(dark, soot, depth), i * 3);
      const heat = 0.12 + 0.95 * depth ** 1.6 + 0.3 * low * depth; // hottest at the back and along the floor
      glow.set(mix3(ember, hot, depth * (0.4 + 0.6 * low)).map((c) => c * heat), i * 3);
    }
    lining.setAttribute('color', new THREE.BufferAttribute(color, 3));
    lining.setAttribute('aBake', new THREE.BufferAttribute(glow, 3));
  }
  const liningMat = food({ roughness: 0.9, clearcoat: 0 }, { glow: true, lift: 0.04 });
  const inside = merged([lining], liningMat, false);
  inside.receiveShadow = true;
  object.add(inside);

  // a soft bloom in front of the open mouth
  const haloMat = new THREE.MeshBasicMaterial({
    map: canvasTexture(128, 64, (g, w, h) => {
      const grad = g.createRadialGradient(w / 2, h * 0.62, 0, w / 2, h * 0.62, w / 2);
      grad.addColorStop(0, 'rgba(255,140,56,1)'); grad.addColorStop(0.45, 'rgba(255,110,40,0.42)'); grad.addColorStop(1, 'rgba(255,90,30,0)');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
    }),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, toneMapped: false,
  });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.7), haloMat);
  halo.position.set(0, MOUTH.y + 0.85, 0.24);
  halo.renderOrder = 5;
  object.add(halo);

  /* ---- door: hinged along the sill, drops forward ---- */
  const door = new THREE.Group();
  door.name = 'door';
  door.position.set(0, MOUTH.y - 0.012, 0.03);
  const T = 0.14;
  const panel = arch({ shrink: 0.03, y0: 0 });
  door.add(merged(slab(panel, T, 0.045), cobalt));
  // window: a wide pill of dark glass in a milk rim
  const pill = (hw, hh, n = 10) => {
    const pts = [];
    for (const [cx, a0] of [[hw - hh, -Math.PI / 2], [-(hw - hh), Math.PI / 2]]) for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * Math.PI; pts.push([cx + Math.cos(a) * hh, 0.66 + Math.sin(a) * hh]); }
    return pts;
  };
  const rim = pill(1.12, 0.33), glassLine = pill(1.02, 0.23);
  const rimN = outward(rim);
  const rimMesh = merged([
    cap(inset(rim, rimN, 0.03), T + 0.04, { holes: [glassLine] }),
    loft([at(rim, T - 0.01), at(rim, T + 0.025), at(inset(rim, rimN, 0.03), T + 0.04)], { flip: true }),
    loft([at(glassLine, T + 0.04), at(glassLine, T + 0.012)], { flip: true }),
  ], milk, false);
  rimMesh.receiveShadow = true;
  door.add(rimMesh);
  const glassMat = new THREE.MeshPhysicalMaterial({ color: '#241a3a', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, emissive: '#ff5a0c', emissiveIntensity: 0 });
  door.add(merged([cap(glassLine, T + 0.014)], glassMat, false));
  // handle: a pink bar on two posts
  const bar = [plain(new THREE.CapsuleGeometry(0.075, 1.5, 6, 14), place(0, 1.2, T + 0.17, 0, 0, Math.PI / 2))];
  for (const x of [-0.62, 0.62]) bar.push(plain(new THREE.CylinderGeometry(0.05, 0.06, 0.18, 12), place(x, 1.2, T + 0.08, Math.PI / 2)));
  door.add(merged(bar, pink));
  object.add(door);

  let shut = 1, glow = 0;
  const light = () => {
    liningMat.userData.uBake.value = 0.25 + glow * 0.85; // kept under the point where the tone map bleaches orange to cream
    glassMat.emissiveIntensity = 0.15 + glow * 1.35;
    haloMat.opacity = glow * (1 - shut) * 0.3;
    halo.visible = haloMat.opacity > 0.004;
  };
  return {
    object, door, mouth: { ...MOUTH },
    setDoor(k) { shut = k; door.rotation.x = (1 - k) * Math.PI / 2; light(); },
    setGlow(k) { glow = k; light(); },
  };
}
