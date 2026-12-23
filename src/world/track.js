// One motion at a time per track. Starting a new one drops the old one; its promise still resolves.
import { ease, tween } from '../clock.js';

const QUICK = 0.18; // seconds any motion may take when the user asked for reduced motion

export function createTrack({ reduced = false } = {}) {
  let live = null;
  const end = (value) => { const l = live; live = null; l.tween.stop(); l.resolve(value); };
  return {
    /** update(t) gets seconds, 0..dur, and always sees both ends unless it is dropped. */
    run(dur, update, { real = reduced ? Math.min(QUICK, dur) : dur } = {}) {
      if (live) end(false);
      let l;
      const promise = new Promise((resolve) => { l = { resolve, dur, update }; });
      l.promise = promise;
      l.tween = tween({ dur: real, ease: ease.linear, update: (k) => update(k * dur), done: () => { if (live === l) { live = null; l.resolve(true); } } });
      live = l;
      update(0);
      return promise;
    },
    /** Jump to the end of the running motion. */
    finish() { if (live) { const l = live; l.update(l.dur); if (live === l) end(true); } },
    /** Leave everything where it is. */
    drop() { if (live) end(false); },
    get busy() { return !!live; },
    get promise() { return live?.promise ?? Promise.resolve(true); },
  };
}

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
/** Progress of t between two moments, eased. */
export const seg = (t, from, to, e = ease.inOut) => e(clamp((t - from) / (to - from)));
