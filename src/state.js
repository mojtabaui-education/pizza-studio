// The order: what was chosen and which step we are on. Pure: no DOM, no three.
import { NAME_DEFAULT, NAME_MAX, OPTIONS, STEPS } from './data.js';

const SINGLE = ['dough', 'sauce', 'cheese'];
const known = (kind, id) => OPTIONS[kind].some((o) => o.id === id);

/**
 * Rules of the path. `seed` is for parseDemo only: normal play starts empty.
 * pick() and toggle() work only on their own step; next() needs that step's choice;
 * bake is left only through baked(), and nothing goes back once the pizza is baked.
 */
export function createOrder(seed = {}) {
  const blank = () => ({ step: 'dough', dough: null, sauce: null, cheese: null, toppings: [], name: NAME_DEFAULT });
  let s = { ...blank(), ...seed };
  const listeners = new Set();
  const change = (patch) => { s = { ...s, ...patch }; for (const fn of [...listeners]) fn(api); return true; };
  const canNext = () => (SINGLE.includes(s.step) ? s[s.step] !== null : s.step === 'toppings' || s.step === 'name');
  const canBack = () => ['sauce', 'cheese', 'toppings'].includes(s.step);
  const move = (by) => change({ step: STEPS[STEPS.findIndex((x) => x.id === s.step) + by].id });

  const api = {
    get step() { return s.step; },
    get dough() { return s.dough; },
    get sauce() { return s.sauce; },
    get cheese() { return s.cheese; },
    get toppings() { return [...s.toppings]; },
    get name() { return s.name; },
    get canNext() { return canNext(); },
    get canBack() { return canBack(); },

    /** true if the choice stands (also when it was already chosen). */
    pick(kind, id) {
      if (s.step !== kind || !SINGLE.includes(kind) || !known(kind, id)) return false;
      return s[kind] === id || change({ [kind]: id });
    },
    /** Returns whether the topping is on afterwards. */
    toggle(id) {
      const on = s.toppings.includes(id);
      if (s.step !== 'toppings' || !known('toppings', id)) return on;
      change({ toppings: on ? s.toppings.filter((t) => t !== id) : [...s.toppings, id] });
      return !on;
    },
    /** On the name step this is the same as stamp(). */
    next() { return canNext() && move(1); },
    back() { return canBack() && move(-1); },
    baked() { return s.step === 'bake' && move(1); },
    stamp() { return s.step === 'name' && move(1); },
    /** Returns the clean name in force. A stamped box keeps its name. */
    rename(text) {
      const name = cleanName(text);
      if (s.step !== 'done' && name !== s.name) change({ name });
      return s.name;
    },
    reset() { return change(blank()); },
    on(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
  return api;
}

// Keeps ZWNJ (Persian needs it) and ZWJ (emoji need it). Drops every other invisible character,
// among them the bidi controls that could turn the text on the box around.
const INVISIBLE = /[\p{Cc}\p{Cs}\p{Co}\u00ad\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/gu;
const EDGE = /^[\s\u200c\u200d]+|[\s\u200c\u200d]+$/gu;
const segmenter = globalThis.Intl?.Segmenter ? new Intl.Segmenter('fa', { granularity: 'grapheme' }) : null;
export const graphemes = (text) => (segmenter ? Array.from(segmenter.segment(text), (g) => g.segment) : [...text]);

export function cleanName(text) {
  const plain = String(text ?? '')
    .replace(/[\t\n\v\f\r\u0085\u2028\u2029]/g, ' ')
    .replace(INVISIBLE, '')
    .replace(/(\p{M}{4})\p{M}+/gu, '$1') // one letter cannot carry a tower of marks
    .replace(/\u200c{2,}/g, '\u200c')
    .replace(/\s+/g, ' ')
    .replace(EDGE, '');
  const name = graphemes(plain).slice(0, NAME_MAX).join('').replace(EDGE, '');
  return /[^\s\p{M}\p{Cf}]/u.test(name) ? name : NAME_DEFAULT;
}

/**
 * ?demo=<step>. Steps before the opened one get a sensible choice; the opened step itself stays open
 * unless the address chooses for it. 'reveal' is the end of the bake: order.step is then 'bake'.
 */
export function parseDemo(search) {
  const q = new URLSearchParams(search);
  const step = q.get('demo');
  if (step !== 'reveal' && !STEPS.some((s) => s.id === step)) return null;
  const at = step === 'reveal' ? 'bake' : step;
  const index = STEPS.findIndex((s) => s.id === at);
  const passed = (kind) => STEPS.findIndex((s) => s.id === kind) < index;

  const seed = { step: at, name: cleanName(q.get('name')) };
  const usual = { dough: 'classic', sauce: 'tomato', cheese: 'mozzarella' };
  for (const kind of SINGLE) {
    const asked = q.get(kind);
    seed[kind] = known(kind, asked) ? asked : passed(kind) ? usual[kind] : null;
  }
  // a layer never lies on a missing one
  if (seed.cheese) seed.sauce ??= usual.sauce;
  if (seed.sauce) seed.dough ??= usual.dough;
  const list = q.get('toppings');
  seed.toppings = list === null
    ? (passed('toppings') ? ['pepperoni', 'olive', 'basil'] : [])
    : [...new Set(list.split(',').map((t) => t.trim()))].filter((id) => known('toppings', id));

  const t = q.has('t') ? Number(q.get('t')) : NaN;
  return { step, order: createOrder(seed), t: Number.isFinite(t) && t >= 0 ? t : null, still: q.has('still') };
}
