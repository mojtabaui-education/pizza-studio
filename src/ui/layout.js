// Decides where the UI sits and which rect it leaves free for the scene.
import { ease, tween } from '../clock.js';

const GAP = 8;

export function createLayout({ world, ui, desk, top, panel, wait, skip, field, reduced }) {
  const root = document.documentElement;
  const vv = window.visualViewport;
  let mode = 'desk'; // 'desk' or 'baking': which part of the UI is up
  let rect = null;
  let move = null;

  // An open on-screen keyboard shrinks only the visual viewport. Pinch zoom does too, so that is left out.
  function keyboard() {
    return !!vv && vv.scale < 1.05 && innerHeight - vv.height > 120 && document.activeElement === field();
  }

  function place() {
    const W = innerWidth, H = innerHeight;
    const typing = keyboard();
    root.dataset.layout = W > H && (W >= 900 || H <= 520) ? 'side' : 'stack';
    root.dataset.height = H < 520 ? 'low' : H < 740 ? 'mid' : 'tall';
    root.toggleAttribute('data-typing', typing);
    ui.style.top = typing ? `${vv.offsetTop}px` : '';
    ui.style.height = typing ? `${vv.height}px` : '';
  }

  function free() {
    const W = innerWidth, H = innerHeight;
    const y0 = ui.offsetTop;
    if (mode === 'baking') {
      const y = y0 + wait.offsetTop + wait.offsetHeight + GAP;
      return { x: 0, y, w: W, h: Math.max(80, y0 + skip.offsetTop - GAP - y) };
    }
    if (root.dataset.layout === 'side') return { x: 0, y: y0, w: W - desk.offsetWidth, h: ui.offsetHeight };
    const y = y0 + top.offsetTop + top.offsetHeight + GAP;
    return { x: 0, y, w: W, h: Math.max(80, y0 + panel.offsetTop - GAP - y) };
  }

  function apply(r) {
    rect = r;
    world.resize(innerWidth, innerHeight, r);
  }

  /** Measure again. dur 0 jumps, otherwise the free rect glides and the camera follows. */
  function update(dur = 0) {
    place();
    const to = free();
    move?.stop();
    if (!rect || dur <= 0 || reduced) return apply(to);
    const from = rect;
    if (['x', 'y', 'w', 'h'].every((k) => Math.abs(from[k] - to[k]) < 0.5)) return undefined;
    move = tween({
      dur, ease: ease.inOut,
      update: (k) => apply(Object.fromEntries(Object.keys(to).map((key) => [key, from[key] + (to[key] - from[key]) * k]))),
    });
    return undefined;
  }

  addEventListener('resize', () => update());
  vv?.addEventListener('resize', () => update(0.25));
  vv?.addEventListener('scroll', () => { if (keyboard()) update(0.25); });

  return { update, setMode(m) { mode = m; }, get rect() { return rect; } };
}
