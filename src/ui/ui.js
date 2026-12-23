// Builds and updates the DOM. It reads the order and reports taps; it never changes the order itself.
import { ease, tween } from '../clock.js';
import { OPTIONS, PLAIN, STEPS } from '../data.js';
import { COPY } from './copy.js';
import { nameField } from './name-field.js';

const $ = (id) => document.getElementById(id);
const make = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};
const COUNTED = STEPS.filter((s) => s.id !== 'bake' && s.id !== 'done');
const labelOf = (kind, id) => OPTIONS[kind].find((o) => o.id === id)?.label ?? '';

export function createUI({ order, thumb, reduced, on }) {
  const el = {
    ui: $('ui'), desk: $('desk'), top: $('top'), back: $('back'), title: $('title'), count: $('count'), progress: $('progress'),
    panel: $('panel'), body: $('body'), cta: $('cta'), baking: $('baking'), wait: $('wait'), skip: $('skip'), live: $('live'),
  };
  const bakeStep = STEPS.find((s) => s.id === 'bake');
  el.back.setAttribute('aria-label', COPY.back);
  el.wait.textContent = bakeStep.title;
  el.skip.textContent = bakeStep.cta;
  const bars = COUNTED.map(() => el.progress.appendChild(make('i')).appendChild(make('b')));

  let step = null;
  let field = null;
  let byKeyboard = false;
  addEventListener('keydown', () => { byKeyboard = true; }, true);
  addEventListener('pointerdown', () => { byKeyboard = false; }, true);

  /* ---- motion, all of it on the app clock ---- */
  const running = new Map();
  function animate(key, opts) {
    running.get(key)?.stop();
    running.set(key, tween({ ...opts, dur: reduced ? 0.01 : opts.dur, delay: reduced ? 0 : opts.delay }));
  }
  // A group answers taps only once it is fully in: skip and the main button share a spot, and a double tap
  // must not press both.
  function show(node, visible, { dur = 0.3, delay = 0, instant = false, then } = {}) {
    const from = Number(node.style.opacity || 0);
    if (from < 1 || !visible) node.inert = true;
    const set = (k) => {
      if (k === 1 && visible) node.inert = false;
      node.style.opacity = from + (visible - from) * k;
      node.style.visibility = k === 1 && !visible ? 'hidden' : 'visible';
    };
    if (instant) { running.get(node)?.stop(); set(1); then?.(); } else animate(node, { dur, delay, update: set, done: then });
  }
  let filled = 0;
  function fill(to, instant) {
    const from = filled;
    const set = (k) => {
      filled = from + (to - from) * k;
      bars.forEach((b, i) => { b.style.transform = `scaleX(${Math.min(1, Math.max(0, filled - i))})`; });
    };
    if (instant) { running.get('bars')?.stop(); set(1); } else animate('bars', { dur: 0.45, update: set });
  }
  function slideIn(from) {
    const parts = [el.title, el.body];
    const set = (k) => parts.forEach((p) => {
      p.style.opacity = k;
      p.style.transform = k === 1 || reduced ? '' : `translateX(${(1 - k) * from}px)`;
    });
    set(0);
    animate('slide', { dur: 0.32, update: set });
  }
  function bump(node) {
    if (!reduced) animate(node, { dur: 0.34, ease: ease.back, update: (k) => { node.style.transform = k === 1 ? '' : `scale(${0.88 + 0.12 * k})`; } });
  }

  /* ---- step bodies ---- */
  function options(kind) {
    const single = kind !== 'toppings';
    const box = make('div', 'options');
    box.dataset.count = OPTIONS[kind].length;
    box.setAttribute('role', single ? 'radiogroup' : 'group');
    box.setAttribute('aria-labelledby', 'title');
    for (const { id, label } of OPTIONS[kind]) {
      const item = make('label', 'option');
      const input = make('input');
      input.type = single ? 'radio' : 'checkbox';
      input.name = kind;
      input.value = id;
      const pic = make('span', 'pic');
      const img = make('img');
      img.alt = '';
      img.draggable = false;
      const src = thumb(kind, id);
      if (src) img.src = src; else img.hidden = true;
      pic.appendChild(make('span', 'crop')).append(img);
      pic.insertAdjacentHTML('beforeend', '<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" /><path d="M7 12.5l3.4 3.4L17 9" /></svg>');
      item.append(input, pic, make('span', 'label', label));
      input.addEventListener('change', () => { bump(img); if (single) on.pick(kind, id); else on.toggle(id); });
      box.append(item);
    }
    return box;
  }
  function nameBody() {
    field = nameField({ value: order.name, onName: on.name });
    return field.el;
  }
  function summary() {
    const box = make('div', 'summary');
    const list = make('dl');
    const row = (kind, value) => {
      const item = make('div', kind);
      item.append(make('dt', '', COPY.layers[kind]), make('dd', '', value));
      list.append(item);
    };
    for (const kind of ['dough', 'sauce', 'cheese']) row(kind, labelOf(kind, order[kind]));
    row('toppings', order.toppings.map((id) => labelOf('toppings', id)).join('، ') || PLAIN);
    box.append(make('h2', '', order.name), list);
    return box;
  }

  /* ---- keep the DOM equal to the order ---- */
  function sync() {
    const info = STEPS.find((s) => s.id === order.step);
    const locked = !!info.locked && !order.canNext;
    el.cta.textContent = locked ? info.locked : info.cta;
    el.cta.setAttribute('aria-disabled', String(locked));
    el.back.hidden = !order.canBack;
    for (const input of el.body.querySelectorAll('.option input')) {
      input.checked = input.name === 'toppings' ? order.toppings.includes(input.value) : order[input.name] === input.value;
    }
  }

  /** Show the order's step. Returns true when the step changed. */
  function goto(next, { instant = false } = {}) {
    if (next === step) return false;
    const was = step;
    step = next;
    document.documentElement.dataset.step = next;
    if (next === 'bake') {
      document.activeElement?.blur();
      show(el.desk, false, { instant });
      show(el.baking, true, { delay: 0.35, instant, then: () => { if (byKeyboard) el.skip.focus({ preventScroll: true }); } });
      el.live.textContent = bakeStep.title;
      return true;
    }
    const index = COUNTED.findIndex((s) => s.id === next);
    const info = STEPS.find((s) => s.id === next);
    field = null;
    el.title.textContent = info.title;
    el.count.hidden = el.progress.hidden = index < 0;
    el.count.textContent = index < 0 ? '' : COPY.count(index + 1, COUNTED.length);
    el.body.replaceChildren(next === 'name' ? nameBody() : next === 'done' ? summary() : options(next));
    sync();
    fill(index < 0 ? COUNTED.length : index + 1, instant || next === 'dough');
    show(el.baking, false, { dur: 0.2, instant });
    const way = STEPS.findIndex((s) => s.id === next) - STEPS.findIndex((s) => s.id === was);
    if (!instant) slideIn(way < 0 ? 18 : -18); // forward comes in from the left
    // Keyboard users start the new step at its title; the title is then read out by the focus itself.
    const jump = byKeyboard && was !== null;
    show(el.desk, true, { instant, then: () => { if (jump) el.title.focus({ preventScroll: true }); } });
    if (was !== null) el.live.textContent = [index < 0 ? '' : COPY.step(index + 1, COUNTED.length), jump ? '' : info.title].filter(Boolean).join(': ');
    return true;
  }

  el.panel.addEventListener('submit', (e) => { e.preventDefault(); if (el.cta.getAttribute('aria-disabled') !== 'true') on.next(); });
  el.back.addEventListener('click', () => on.back());
  el.skip.addEventListener('click', () => on.skip());

  return {
    el, sync, goto,
    get field() { return field?.input ?? null; },
    /** The panel makes way while the stamp lands. */
    hidePanel() { document.activeElement?.blur(); show(el.desk, false, { dur: 0.2 }); },
    get step() { return step; },
  };
}

export function showNoWebgl() {
  document.getElementById('ui').remove();
  document.getElementById('gl').remove();
  document.body.append(make('p', 'no-webgl', COPY.noWebgl));
}
