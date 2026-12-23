// Where every piece lies. Pure numbers, seeded: the same pizza on every load.
import { rng } from '../clock.js';

export const WANTED = { pepperoni: 8, mushroom: 7, olive: 9, pepper: 8, basil: 7 };
const FILL = 0.6; // share of the sauce area that footprints may take; circles pack badly above this
const GAP = 0.015;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * sizes: { kind: footprint radius }, R: sauce radius. Returns { kind: [{ x, z, turn, tilt, size, scale }] }.
 * No two footprints touch, whatever the mix of kinds, because all kinds are laid out together.
 * Each kind also keeps its distance from itself, so it looks spread out when it is the only one.
 */
export function layoutSeats(footprints, R) {
  const kinds = Object.keys(footprints);
  const count = Object.fromEntries(kinds.map((k) => [k, WANTED[k] ?? 7]));
  let sizes = { ...footprints };
  const fill = () => kinds.reduce((a, k) => a + count[k] * (sizes[k] + GAP / 2) ** 2, 0) / R ** 2;
  // Fewer pieces first, then slightly smaller ones, then fewer again, then smaller until they fit.
  const ease = () => {
    const over = (min) => kinds.filter((x) => count[x] > min(x)).sort((a, b) => sizes[b] * count[b] - sizes[a] * count[a])[0];
    const shrunk = sizes[kinds[0]] / footprints[kinds[0]];
    const k = over((x) => (x === 'olive' ? 8 : 6)) ?? (shrunk > 0.87 ? null : over(() => 5));
    if (k) count[k]--; else sizes = Object.fromEntries(kinds.map((x) => [x, sizes[x] * 0.98]));
  };
  for (;;) {
    while (fill() > FILL) ease();
    let best = null;
    for (let seed = 1; seed <= 14; seed++) {
      const seats = settle(kinds, sizes, count, R, seed);
      const s = spread(seats, kinds, R);
      if (clear(seats, R) && (!best || s > best.s)) best = { seats, s };
    }
    if (best) return Object.fromEntries(kinds.map((k) => [k, best.seats.filter((p) => p.kind === k).map(({ kind, ...p }) => ({ ...p, scale: p.size / footprints[k] }))]));
    ease();
  }
}

function settle(kinds, sizes, count, R, seed) {
  const rand = rng(seed * 7919);
  const seats = [];
  kinds.forEach((kind) => {
    const n = count[kind];
    const start = rand() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt((i + 0.5) / n) * (R - sizes[kind]);
      seats.push({ kind, size: sizes[kind], x: r * Math.cos(start + i * GOLDEN), z: r * Math.sin(start + i * GOLDEN), turn: rand() * Math.PI * 2, tilt: rand() * Math.PI * 2 });
    }
  });
  const STEPS = 420;
  for (let step = 0; step < STEPS; step++) {
    const soft = Math.max(0, 1 - step / (STEPS * 0.7)) * 0.12; // own-kind distance matters first, contact last
    for (let i = 0; i < seats.length; i++) {
      const a = seats[i];
      for (let j = i + 1; j < seats.length; j++) {
        const b = seats[j];
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz) || 1e-6;
        let push = Math.max(0, a.size + b.size + GAP * 1.6 - d) / 2;
        if (a.kind === b.kind) push = Math.max(push, Math.max(0, (1.62 * R) / Math.sqrt(count[a.kind]) - d) * soft);
        if (!push) continue;
        a.x -= (dx / d) * push; a.z -= (dz / d) * push;
        b.x += (dx / d) * push; b.z += (dz / d) * push;
      }
    }
    for (const p of seats) {
      const r = Math.hypot(p.x, p.z), max = R - p.size - GAP;
      if (r > max) { p.x *= max / r; p.z *= max / r; }
    }
  }
  return seats;
}

export function clear(seats, R) {
  return seats.every((a, i) => Math.hypot(a.x, a.z) + a.size <= R
    && seats.every((b, j) => j <= i || Math.hypot(a.x - b.x, a.z - b.z) >= a.size + b.size));
}

/** Worst kind's evenness: 0 = in a heap, about 1 = as far apart as n pieces can be and centred. */
export function evenness(points, R) {
  const n = points.length;
  let near = Infinity, cx = 0, cz = 0;
  points.forEach((a, i) => {
    cx += a.x / n; cz += a.z / n;
    points.forEach((b, j) => { if (j > i) near = Math.min(near, Math.hypot(a.x - b.x, a.z - b.z)); });
  });
  return near / ((1.62 * R) / Math.sqrt(n)) - Math.hypot(cx, cz) / R;
}
const spread = (seats, kinds, R) => Math.min(...kinds.map((k) => evenness(seats.filter((p) => p.kind === k), R)));

/** n places evenly over a disc of radius 1 (cheese). */
export function sprinkle(n, seed) {
  const rand = rng(seed);
  return Array.from({ length: n }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / n), a = i * GOLDEN + (rand() - 0.5) * 0.5;
    return { x: r * Math.cos(a), z: r * Math.sin(a), rand: [rand(), rand(), rand(), rand(), rand()] };
  });
}
