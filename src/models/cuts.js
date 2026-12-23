// The slice lines. They are painted by the food materials themselves (see CUT in lib.js), so they run over
// crust, cheese and toppings alike. This object only tells those materials where the pizza is and how far
// the cutting has got.
import * as THREE from 'three';
import { CUT } from './lib.js';

export function createCuts() {
  // one empty triangle, drawn first: its only job is to be drawn, so the frame below is fresh every frame
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const probe = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }));
  probe.frustumCulled = false;
  probe.renderOrder = -1000;
  probe.onBeforeRender = () => { CUT.frame.value.copy(probe.matrixWorld).invert(); };
  const object = new THREE.Group().add(probe);
  object.name = 'cuts';

  // Hiding the object must hide the lines too, although nothing of it is drawn.
  let amount = 0, shown = true;
  Object.defineProperty(object, 'visible', {
    get: () => shown,
    set(v) { shown = !!v; CUT.amount.value = shown ? amount : 0; },
  });
  return {
    object,
    /** 0 = whole, 1 = 8 slices. The four cuts are made one after another. */
    set(k) { amount = k; CUT.amount.value = shown ? k : 0; },
  };
}
