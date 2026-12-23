// The oven sequence. bakeAt(t) is a plain function of time: skipping is just asking for the last moment,
// and stopping half way leaves a set of numbers (`rig`) that can be led back to rest.
import * as THREE from 'three';
import { ease } from '../clock.js';
import { BOARD, POSES } from '../stage/stage.js';
import { clamp, lerp, seg } from './track.js';

export const BAKE_TIME = 6.5;
/** Seconds between the pizza leaving the oven and the end of the sequence. */
export const STEAM_AT_END = 1.5;
const FRONT = -3.85; // z of the oven's face when it is close
const HOME = { x: 0.75, z: -5.1, turn: -0.14, width: 2.7 };
const REST = { near: 0, blur: 1, sharp: false, mood: 0, door: 1, glow: 0.3, heat: 0, puff: 0, peel: 0, peelY: 0, peelZ: 0, x: 0, y: 0, z: 0, lean: 0 };
const VIEW = { ...POSES.bake, el: 19, w: 5.3, d: 3.2, h: 6.5, y: 1.45, z: -2.6, x: 0, az: 0 };

export function createKitchen(models, stage, pizza) {
  const { oven, peel } = models;
  stage.props.oven.removeFromParent();
  stage.props.oven = oven.object;
  const wide = new THREE.Box3().setFromObject(oven.object).getSize(new THREE.Vector3()).x;
  const homeScale = HOME.width / wide;
  stage.bg.add(oven.object);
  stage.main.add(peel.object);

  // Warm light from inside the oven, so it never lights the oven's own face. One for each scene so that both keep the same shaders.
  const lamps = [stage.main, stage.bg].map((scene) => {
    const l = new THREE.PointLight('#ff8a3c', 0, 16, 1.6);
    scene.add(l);
    return l;
  });
  const room = [];
  for (const scene of [stage.main, stage.bg]) {
    scene.traverse((o) => { if (o.isDirectionalLight || o.isHemisphereLight) room.push({ light: o, full: o.intensity, color: o.color.clone() }); });
  }
  const air = stage.bg.background.clone(), cloth = stage.props.table.material.color.clone();
  const aside = [[stage.props.pin, -3.2], [stage.props.shaker, 2.4]].map(([o, by]) => ({ o, x: o.position.x, by })); // they stand where the oven comes
  const DUSK = new THREE.Color('#f0a468'), AMBER = new THREE.Color('#ffb066'), c = new THREE.Color();

  // The bloom at the mouth is one flat plane: a crust poking through it would show as a dark spot.
  let bloom = null;
  oven.object.traverse((o) => { if (o.isMesh && o.material.blending === THREE.AdditiveBlending) bloom = o; });

  const rig = { ...REST };
  let sharp = false, last = '';

  function draw() {
    const n = rig.near, o = oven.object;
    const s = lerp(homeScale, 1, n) ;
    o.scale.set(s * (1 + rig.puff * 0.5), s * (1 - rig.puff), s * (1 + rig.puff * 0.5));
    o.position.set(lerp(HOME.x, 0, n), 0, lerp(HOME.z, FRONT, n));
    o.rotation.y = lerp(HOME.turn, 0, n);
    oven.setDoor(rig.door);
    oven.setGlow(rig.glow);
    if (bloom) {
      const plane = FRONT + bloom.position.z;
      const crossing = clamp((rig.z + 1.9 - plane) / 0.3 + 1) * clamp((plane - (rig.z - 1.9)) / 0.3 + 1);
      bloom.material.opacity *= 1 - crossing;
    }
    if (sharp !== rig.sharp) { sharp = rig.sharp; stage.setSharp(o, sharp); }

    peel.object.visible = rig.peel > 0;
    peel.object.position.set(0, BOARD.top + rig.peelY, rig.peelZ);
    pizza.root.position.set(rig.x, rig.y, rig.z);
    pizza.root.rotation.x = rig.lean;

    for (const l of lamps) { l.position.set(0, 1.95 * s, o.position.z - 3.7 * s); l.intensity = rig.heat * 60; }
    for (const r of room) { r.light.intensity = r.full * (1 - 0.62 * rig.mood); r.light.color.copy(r.color).lerp(AMBER, rig.mood * 0.55); }
    stage.main.environmentIntensity = stage.bg.environmentIntensity = 0.5 * (1 - 0.45 * rig.mood);
    c.copy(air).lerp(DUSK, rig.mood * 0.85);
    stage.bg.background.copy(c);
    stage.bg.fog.color.copy(c);

    stage.props.table.material.color.copy(cloth).lerp(DUSK, rig.mood * 0.8);
    for (const a of aside) a.o.position.x = a.x + a.by * n;

    stage.setBlur(rig.blur);
    // the shadow map covers the board at rest and the board and oven while baking
    const far = clamp(1 - rig.blur);
    stage.setShadowArea(lerp(3.4, 6, far), lerp(0, -2.6, far));
    const now = `${n.toFixed(3)} ${rig.door.toFixed(2)} ${sharp}`;
    if (now !== last) { last = now; stage.refreshPropShadows(); }
    stage.invalidate(true);
  }

  /** from: camera pose at the start. Returns the camera pose for this moment. */
  function bakeAt(t, from) {
    const inside = oven.mouth.y - BOARD.top + 0.02; // height of the oven floor seen from the board's top
    const deep = FRONT - 2.15;
    const T = BAKE_TIME;

    rig.near = seg(t, 0, 0.75) * (1 - seg(t, 5.65, T - 0.05));
    rig.blur = 1 - seg(t, 0.55, 1.15) * (1 - seg(t, 5.36, 6.05));
    rig.sharp = t >= 1.16 && t < 5.35; // back only once the door is shut
    rig.door = t < 3 ? 1 - seg(t, 0.75, 1.3) + seg(t, 2.35, 2.72, ease.in) : 1 - seg(t, 3.8, 4.08, ease.out) + seg(t, 5.0, 5.34);
    const cooking = seg(t, 2.6, 3.0) * (1 - seg(t, 4.9, 5.8));
    rig.mood = cooking;
    const flare = Math.sin(clamp((t - 3.75) / 0.8) * Math.PI);
    rig.heat = 0.25 * seg(t, 0.8, 1.5) * (1 - seg(t, 4.9, 5.8)) + cooking * 0.65 + flare * 0.7;
    rig.glow = 0.3 + 0.35 * seg(t, 0.8, 1.5) * (1 - seg(t, 5, 5.9)) + 0.35 * cooking + flare * 0.1 - (cooking > 0.9 && t < 3.8 ? 0.12 * Math.sin(t * 21) ** 2 : 0);
    rig.glow = clamp(rig.glow);
    // the oven chews: a thud when the door shuts, then two puffs
    const u = t - 2.72;
    rig.puff = u > 0 && t < 3.8 ? 0.035 * Math.exp(-u * 7) * Math.cos(u * 30) + 0.022 * Math.sin((t - 3) * 11) * seg(t, 3, 3.15) * (1 - seg(t, 3.6, 3.78)) : 0;

    // peel: under the pizza, into the oven, out empty; then in again to fetch it and away
    const lifted = peel.top + 0.02;
    const inK = seg(t, 1.35, 2.05), outK = seg(t, 4.32, 4.92);
    const up = seg(t, 0.95, 1.4) * (1 - seg(t, 4.8, 5.08, ease.in));
    const carryZ = deep * (t < 3 ? inK : 1 - outK);
    const carryY = lerp(0, inside - 0.02, up);
    rig.peel = (t < 2.75 || t > 3.98) && t < 5.5 ? 1 : 0;
    if (t < 3) {
      rig.peelZ = t < 2.05 ? lerp(7.5, 0, seg(t, 0.05, 0.6, ease.out)) + carryZ : lerp(deep, 6.5, seg(t, 2.08, 2.6));
      rig.peelY = carryY;
    } else {
      rig.peelZ = t < 4.32 ? lerp(6.5, deep, seg(t, 3.98, 4.3)) : t < 5.08 ? carryZ : lerp(0, 9, seg(t, 5.08, 5.45, ease.in));
      rig.peelY = carryY;
    }
    // the pizza hops onto the blade, rides, stays inside, rides back, drops onto the board
    const hopOn = seg(t, 0.28, 0.5, ease.out);
    rig.z = t < 2.05 || t > 4.32 ? carryZ : deep;
    rig.y = carryY + lifted * hopOn * (1 - seg(t, 5.08, 5.26, ease.in)) + Math.sin(seg(t, 0.28, 0.62, ease.linear) * Math.PI) * 0.12;
    rig.x = 0;
    rig.lean = 0;

    pizza.setCooked({ bake: seg(t, 2.75, 3.75), melt: seg(t, 2.75, 3.75), cuts: seg(t, 5.15, 5.95, ease.linear) });
    draw();

    const go = seg(t, 0.25, 1.35), back = seg(t, 4.75, 6.4);
    const push = 1 - 0.07 * seg(t, 2.2, 3.9) * (1 - back); // lean in while waiting
    const pose = {};
    for (const key of ['el', 'az', 'w', 'd', 'h', 'x', 'y', 'z']) {
      const target = (POSES.reveal[key] ?? 0);
      const mid = VIEW[key] * (key === 'w' || key === 'd' || key === 'h' ? push : 1);
      pose[key] = lerp(lerp(from[key] ?? 0, mid, go), target, back);
    }
    return pose;
  }

  draw();
  return {
    bakeAt, rig, draw,
    get resting() { return Object.keys(REST).every((k) => rig[k] === REST[k]); },
    /** Lead the set back to rest. k 0..1, from = copy of rig at the start, held = the pizza is still where it was. */
    calm(k, from, held) {
      for (const key of Object.keys(REST)) rig[key] = typeof REST[key] === 'number' ? lerp(from[key], REST[key], k) : from[key];
      rig.peel = held ? from.peel : 0;
      rig.sharp = held && from.sharp;
      for (const key of ['x', 'y', 'z', 'lean']) rig[key] = held ? from[key] : 0;
      draw();
    },
    rest() { Object.assign(rig, REST); draw(); },
  };
}
