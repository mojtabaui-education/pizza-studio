// Draws the background scene small, blurs it, and shows it behind the sharp scene.
import * as THREE from 'three';

const quadVert = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }';
const blurFrag = `
  uniform sampler2D tex; uniform vec2 stepUv; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tex, vUv).rgb * 0.1329;
    float w[6]; w[0] = 0.1258; w[1] = 0.1067; w[2] = 0.0810; w[3] = 0.0551; w[4] = 0.0336; w[5] = 0.0314;
    for (int i = 0; i < 6; i++) { vec2 o = stepUv * float(i + 1); c += (texture2D(tex, vUv + o).rgb + texture2D(tex, vUv - o).rgb) * w[i]; }
    gl_FragColor = vec4(c, 1.0);
  }`;
// The noise hides banding on the flat blue.
const showFrag = `
  uniform sampler2D tex; varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    gl_FragColor = vec4(texture2D(tex, vUv).rgb, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb += (hash(gl_FragCoord.xy) - 0.5) / 160.0;
  }`;

const SOFT_SCALE = 0.5; // of CSS pixels
const RADIUS = 13; // CSS pixels at full blur, for a 390 px wide view

export function createBackdrop(renderer, scene, camera) {
  const opts = { type: THREE.HalfFloatType, depthBuffer: false };
  const sceneRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const pingRT = new THREE.WebGLRenderTarget(4, 4, opts);
  const outRT = new THREE.WebGLRenderTarget(4, 4, opts);
  const geo = new THREE.PlaneGeometry(2, 2);
  const blurMat = new THREE.ShaderMaterial({ vertexShader: quadVert, fragmentShader: blurFrag, uniforms: { tex: { value: null }, stepUv: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false });
  const blurScene = new THREE.Scene();
  const blurQuad = new THREE.Mesh(geo, blurMat);
  blurQuad.frustumCulled = false;
  blurScene.add(blurQuad);

  const quad = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: quadVert, fragmentShader: showFrag, uniforms: { tex: { value: outRT.texture } }, depthTest: false, depthWrite: false }));
  quad.frustumCulled = false;
  quad.renderOrder = -100;

  let size = { W: 4, H: 4, dpr: 1 };
  let blur = 1;
  let sharpBuffers = null;

  function allocate() {
    const sharp = blur < 0.98;
    sharpBuffers = sharp;
    const s = sharp ? size.dpr : SOFT_SCALE;
    for (const rt of [sceneRT, pingRT, outRT]) rt.setSize(Math.max(2, Math.round(size.W * s)), Math.max(2, Math.round(size.H * s)));
  }

  function draw() {
    if (sharpBuffers !== blur < 0.98) allocate();
    renderer.setRenderTarget(sceneRT);
    renderer.clear();
    renderer.render(scene, camera);
    if (blur <= 0.01) { quad.material.uniforms.tex.value = sceneRT.texture; return; }
    const r = (RADIUS * blur * Math.max(1, Math.min(size.W, size.H) / 390)) / 6;
    const pass = (src, dst, x, y) => {
      blurMat.uniforms.tex.value = src.texture;
      blurMat.uniforms.stepUv.value.set(x, y);
      renderer.setRenderTarget(dst);
      renderer.render(blurScene, camera);
    };
    pass(sceneRT, pingRT, r / size.W, 0);
    pass(pingRT, outRT, 0, r / size.H);
    quad.material.uniforms.tex.value = outRT.texture;
  }

  return {
    quad, draw,
    resize(W, H, dpr) { size = { W, H, dpr }; allocate(); },
    setBlur(k) { blur = Math.min(1, Math.max(0, k)); },
  };
}
