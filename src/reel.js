// ?reel: the site plays its own 9:16 clip. It taps the real buttons of the real app, on the app clock,
// so it runs live in a browser and frame by frame in tools/reel.mjs.
import { ease, tween, wait } from './clock.js';
import { OPTIONS } from './data.js';

const NAME = 'فقط مال خودم';
/** The order the app opens with: the finished pizza of the first frame. The same one is then built again by hand. */
export const START = `demo=done&dough=thin&sauce=tomato&cheese=mozzarella&toppings=pepperoni,mushroom,olive,basil&name=${encodeURIComponent(NAME)}`;

const HOOK = 'این یکی رو<br><mark>فقط برای خودم</mark><br>ساختم.';
const SAY = {
  dough: 'خمیرش لبه‌پنیری؟ نه، نازک.',
  sauce: 'سسش؟ فقط گوجه.',
  cheese: 'پنیرش هم موتزارلا.',
  toppings: 'روش هرچی دلم بخواد.',
  bake: 'حالا بره تو تنور…',
  name: 'اسمش رو هم خودم می‌ذارم.',
  done: 'پیتزای تو، قانون تو.',
};

// Social apps cover the top 230, the bottom 420 and, low down, the right 150 of 1080x1920. On a phone-shaped
// screen the caption takes the place of the title plate, and the panel becomes a card inside those margins.
const CSS = `
:root { --reel-top: 12.2vh; --reel-low: 22.2vh; --reel-side: 14.2vw; }
#reel, #reel * { pointer-events: none; }
#reel { position: fixed; inset: 0; z-index: 9; overflow: hidden; }
#reel .say, #reel .hook { position: absolute; top: var(--reel-top); left: 50%; opacity: 0; color: var(--ink); background: var(--milk); font-weight: 700; text-align: center; }
#reel .say { padding: 7px 24px 9px; border-radius: 24px; font-size: 25px; line-height: 1.5; white-space: nowrap; }
#reel .hook { padding: 14px 30px 18px; border-radius: 34px; font-size: 41px; line-height: 1.42; white-space: nowrap; }
#reel mark { color: inherit; background: var(--gum); border-radius: 14px; padding: 0 12px 3px; }
#reel .finger { position: absolute; top: 0; left: 0; width: 46px; height: 46px; margin: -23px; opacity: 0; }
#reel .finger i { position: absolute; inset: 0; border-radius: 50%; }
#reel .dot { background: rgb(255 248 238 / .6); border: 3px solid var(--ink); }
#reel .ring { border: 3px solid var(--ink); opacity: 0; }
#name { caret-color: transparent; }
.option input:focus-visible ~ .pic, #cta:focus-visible { outline: none; }
#skip { visibility: hidden; }
[data-layout='stack'] {
  --tile: 58px;
  #top { top: var(--reel-top); height: 56px; padding: 0; visibility: hidden; }
  #wait { top: var(--reel-top); height: 56px; visibility: hidden; }
  #skip { bottom: var(--reel-low); }
  #panel { bottom: var(--reel-low); inset-inline: var(--reel-side); padding: 12px 14px 18px; border-radius: 26px; }
  #cta { margin-top: 10px; min-height: 50px; }
  .options { min-height: 0; }
  .options[data-count='5'] { gap: 6px; }
  .options[data-count='5'] .label { font-size: 12px; }
  .name input { height: 50px; padding-inline: 14px 88px; }
  #letters { top: 15px; inset-inline-end: 14px; }
  .summary h2 { font-size: 20px; }
  .summary dl { gap: 4px 8px; margin-top: 4px; }
  .summary .toppings dt { display: none; }
}
[data-layout='side'] {
  #reel .say, #reel .hook { left: calc(50% - 200px); } /* over the scene, not over the panel */
  #wait { visibility: hidden; }
}`;

const $ = (s) => document.querySelector(s);
const div = (cls, html = '') => Object.assign(document.createElement('div'), { className: cls, innerHTML: html });
const mix = (a, b, k) => a + (b - a) * k;
const move = (dur, update, e = ease.inOut) => new Promise((done) => { tween({ dur, ease: e, update, done }); });
const until = async (ok) => { while (!ok()) await wait(1 / 60); };

/** Call after the app has shown START. Returns { done }, true when the clip is over. */
export function createReel({ world, order, thumb, reduced }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const root = div('');
  root.id = 'reel';
  const hook = div('hook', HOOK), say = div('say'), finger = div('finger', '<i class="ring"></i><i class="dot"></i>');
  const [ring, dot] = finger.children;
  root.append(hook, say, finger);
  document.body.append(root);
  const ui = $('#ui'), stack = () => document.documentElement.dataset.layout === 'stack';

  const state = { done: false };
  // A visitor's own taps would derail the script, so they wait until it is over.
  for (const type of ['pointerdown', 'mousedown', 'touchstart', 'click', 'keydown']) {
    addEventListener(type, (e) => { if (!state.done && e.isTrusted) { e.stopImmediatePropagation(); e.preventDefault(); } }, { capture: true, passive: false });
  }

  /* ---- framing: the app's free rect, stretched per scene so the pizza stays large between caption and card ---- */
  const resize = world.resize;
  let raw = null;
  let from = null, to = null, mixed = 1;
  // shot(W, H, r) -> rect; null keeps the app's own
  const cut = (shot, W, H, r) => (shot && stack() ? shot(W, H, r) : r);
  world.resize = (W, H, r) => {
    raw = [W, H, r];
    const a = cut(from, ...raw), b = cut(to, ...raw);
    resize(W, H, Object.fromEntries(['x', 'y', 'w', 'h'].map((k) => [k, mix(a[k], b[k], mixed)])));
  };
  function frameTo(shot, dur) {
    from = to; to = shot; mixed = 0;
    if (!dur) { mixed = 1; world.resize(...raw); return undefined; }
    return move(dur, (k) => { mixed = k; world.resize(...raw); });
  }
  const grow = (up, down, side = 0) => (W, H, r) => ({ x: r.x - side * W, y: r.y - up * H, w: r.w + 2 * side * W, h: r.h + (up + down) * H });
  const SHOT = {
    hook: (W, H) => ({ x: 0, y: 0.35 * H, w: W, h: 0.45 * H }),
    build: grow(0.02, 0.025),
    bake: grow(0.03, 0.08),
    name: grow(0.05, 0.035, 0.08),
    // fixed, so the camera is already there when the summary card comes in under the box
    done: (W, H) => ({ x: -0.08 * W, y: 0.137 * H, w: 1.16 * W, h: 0.42 * H }),
  };

  // the app leaves the oven shot the moment it is reached; the clip looks at the pizza a little longer
  const bake = world.bake;
  world.bake = () => bake().then(() => wait(1.1));

  /* ---- words ---- */
  const place = (el, k, y = 0) => { el.style.opacity = k; el.style.transform = `translate(-50%, ${y}px)`; };
  async function hush() {
    if (say.textContent) await move(0.14, (k) => place(say, 1 - k, -8 * k), ease.linear);
    say.textContent = '';
  }
  async function caption(text) {
    await hush();
    say.textContent = text;
    await move(0.26, (k) => place(say, k, 10 * (1 - k)), ease.out);
  }

  /* ---- the finger ---- */
  const at = { x: innerWidth * 0.5, y: innerHeight * 0.92, seen: 0, press: 0 };
  function drawFinger() {
    finger.style.opacity = at.seen;
    finger.style.transform = `translate(${at.x}px, ${at.y}px)`;
    dot.style.transform = `scale(${1 - 0.24 * at.press})`;
  }
  function reach(x, y, dur) {
    const a = { ...at };
    return move(reduced ? 0.01 : dur, (k) => { at.x = mix(a.x, x, k); at.y = mix(a.y, y, k); at.seen = Math.max(a.seen, Math.min(1, k * 2.5)); drawFinger(); });
  }
  const press = (to01, dur) => { const p = at.press; return move(dur, (k) => { at.press = mix(p, to01, k); drawFinger(); }, ease.out); };
  const ripple = () => { move(0.45, (k) => { ring.style.opacity = 0.8 * (1 - k); ring.style.transform = `scale(${1 + 0.9 * k})`; }, ease.out); };
  const leave = () => { const s = at.seen; return move(0.2, (k) => { at.seen = s * (1 - k); drawFinger(); }); };

  /** Tap what is really under that point; anything else in the way is an error, not a silent click. */
  async function tap(selector, { x = 0.5, y = 0.5, dur = 0.34 } = {}) {
    const box = $(selector).getBoundingClientRect();
    const px = box.left + box.width * x, py = box.top + box.height * y;
    await reach(px, py, dur);
    await until(() => !$(selector).closest('[inert]'));
    const hit = document.elementFromPoint(px, py), want = $(selector);
    if (!want.contains(hit) && hit !== want) throw new Error(`reel: ${selector} is covered by ${hit?.id || hit?.className}`);
    await press(1, 0.07);
    ripple();
    if (want.id === 'cta') want.style.transform = 'translateY(3px)';
    if (want.id === 'name') want.focus({ preventScroll: true }); else hit.click();
    await press(0, 0.12);
    if (want.id === 'cta') want.style.transform = '';
  }
  const pick = (id, opts) => tap(`.option:has([value="${id}"])`, { y: 0.4, ...opts });
  const go = () => tap('#cta', { x: 0.16 }); // at the end of the button, so its words stay readable

  /** Turn the pizza by hand. by = share of the screen's width. */
  async function swipe(by, dur, { x = 0.5 - by / 2, y, e = ease.inOut }) {
    const gl = $('#gl'), fire = (type, k) => gl.dispatchEvent(new PointerEvent(type, { pointerId: 77, pointerType: 'touch', clientX: innerWidth * (x + by * k), clientY: innerHeight * y }));
    fire('pointerdown', 0);
    await move(dur, (k) => { fire('pointermove', k); if (at.seen) { at.x = innerWidth * (x + by * k); drawFinger(); } }, e);
    fire('pointerup', 1);
  }

  /* ---- the path ---- */
  async function play() {
    // the hook: the finished pizza, turning slowly
    await swipe(0.3, 2.1, { y: 0.6, e: ease.linear });

    // the app's own "make another one" shrinks it back to a ball of dough
    $('#cta').click();
    frameTo(SHOT.build, 0.9);
    await move(0.25, (k) => place(hook, 1 - k, -12 * k), ease.linear);
    move(0.35, (k) => { ui.style.opacity = k; });
    caption(SAY.dough);
    await wait(0.35);
    await pick('stuffed', { dur: 0.5 });
    await wait(0.75);
    await pick('thin');
    await wait(0.75);
    await go();

    caption(SAY.sauce);
    await wait(0.45);
    await pick('tomato');
    await wait(1.3);
    await go();

    caption(SAY.cheese);
    await wait(0.45);
    await pick('mozzarella');
    await wait(1.35);
    await go();

    caption(SAY.toppings);
    await wait(0.45);
    for (const id of ['pepperoni', 'mushroom', 'olive', 'basil']) { await pick(id, { dur: 0.26 }); await wait(0.16); }
    await wait(0.35);
    await reach(innerWidth * 0.3, innerHeight * 0.4, 0.3);
    await press(1, 0.08);
    await swipe(0.4, 0.6, { x: 0.3, y: 0.4 });
    await press(0, 0.1);
    await go();

    leave();
    caption(SAY.bake);
    frameTo(SHOT.bake, 0.6);
    await wait(4.2);
    await hush(); // nothing over the pizza when it comes out
    await until(() => order.step === 'name');

    caption(SAY.name);
    frameTo(SHOT.name, 0.7);
    await wait(0.75);
    $('#name').inputMode = 'none'; // no on-screen keyboard over the box
    await tap('#name', { x: 0.5 });
    leave();
    for (let i = 1; i <= NAME.length; i++) {
      const input = $('#name');
      input.value = NAME.slice(0, i);
      input.dispatchEvent(new InputEvent('input', { bubbles: true }));
      await wait(0.085);
    }
    await wait(0.4);
    await go();
    leave();

    frameTo(SHOT.done, 0.7);
    await wait(0.7); // the stamp lands
    await caption(SAY.done);
    await wait(3);
    state.done = true;
  }

  // the first frame, complete before anything runs
  ui.style.opacity = 0;
  place(hook, 1);
  raw = [innerWidth, innerHeight, { ...world.stage.view.rect }];
  // the option pictures are normally taken before anything is baked; a baked pizza would leave its cuts in them
  world.apply(undefined, 'dough');
  for (const kind in OPTIONS) for (const { id } of OPTIONS[kind]) thumb(kind, id);
  world.apply(order, 'reveal');
  frameTo(SHOT.hook, 0);
  play().catch((e) => { state.error = String(e); console.error(e); });
  return state;
}
