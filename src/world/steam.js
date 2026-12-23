// A few soft sprites over the baked pizza. They thin out after a while, so a still scene stops drawing.
import * as THREE from 'three';
import { clamp } from './track.js';

const PUFFS = [[-0.55, 0.25, 0], [0.4, -0.35, 0.37], [0.1, 0.55, 0.68], [0.65, 0.3, 0.2], [-0.2, -0.5, 0.83]];
const LIFE = 2.6, LAST = 16;

export function createSteam(parent) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,.85)');
  grad.addColorStop(0.45, 'rgba(255,255,255,.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const group = new THREE.Group();
  group.name = 'steam';
  const sprites = PUFFS.map(() => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
    s.renderOrder = 5;
    group.add(s);
    return s;
  });
  group.visible = false;
  parent.add(group);
  return {
    /** age: seconds since the pizza left the oven; null = no steam. Returns whether anything shows. */
    at(age, root) {
      const on = age !== null && age > 0 && age < LAST;
      group.visible = on;
      if (!on) return false;
      const all = clamp(age / 0.5) * clamp((LAST - age) / 5);
      if (root) group.position.copy(root.position);
      sprites.forEach((s, i) => {
        const [x, z, phase] = PUFFS[i];
        const k = (age / LIFE + phase) % 1;
        s.position.set(x + Math.sin(k * 5 + i * 2) * 0.12, 0.35 + k * 1.25, z);
        s.scale.set(0.5 + k * 0.6, 0.8 + k * 0.9, 1);
        s.material.opacity = Math.sin(k * Math.PI) * 0.5 * all;
      });
      return true;
    },
  };
}
