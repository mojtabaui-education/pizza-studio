// The one app clock. Every timer and tween runs on it, never on setTimeout or CSS time,
// so tests and the video capture can step the app frame by frame.
export const clock = { t: 0 };
const timers = new Set();
const tweens = new Set();

export const ease = {
  linear: (k) => k,
  in: (k) => k * k,
  out: (k) => 1 - (1 - k) ** 3,
  inOut: (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2),
  back: (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2,
  bounce: (k) => {
    if (k < 1 / 2.75) return 7.5625 * k * k;
    if (k < 2 / 2.75) return 7.5625 * (k -= 1.5 / 2.75) * k + 0.75;
    if (k < 2.5 / 2.75) return 7.5625 * (k -= 2.25 / 2.75) * k + 0.9375;
    return 7.5625 * (k -= 2.625 / 2.75) * k + 0.984375;
  },
};

/** Run fn after `sec` seconds of app time. Returns a cancel function. */
export function after(sec, fn) {
  const t = { at: clock.t + sec, fn };
  timers.add(t);
  return () => timers.delete(t);
}
export const wait = (sec) => new Promise((r) => after(sec, r));

/** update(eased 0..1). Returns { stop(), finish() }. */
export function tween({ dur = 0.5, delay = 0, ease: e = ease.out, update, done }) {
  const w = { t: -delay, dur, e, update, done };
  tweens.add(w);
  return {
    stop() { tweens.delete(w); },
    finish() { if (tweens.delete(w)) { update(1); done?.(); } },
  };
}

export function stepClock(dt) {
  clock.t += dt;
  for (const t of [...timers].sort((a, b) => a.at - b.at)) if (t.at <= clock.t && timers.delete(t)) t.fn();
  for (const w of [...tweens]) {
    if (!tweens.has(w)) continue;
    w.t += dt;
    if (w.t < 0) continue;
    const k = w.dur > 0 ? Math.min(1, w.t / w.dur) : 1;
    w.update(w.e(k));
    if (k === 1 && tweens.delete(w)) w.done?.();
  }
}
export const idle = () => tweens.size === 0 && timers.size === 0;

/** Seeded random, so every load places things the same way. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
