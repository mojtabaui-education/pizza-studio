// The scene as the interface sees it (WORLD.md, "World"). This file only decides who moves when:
//   pizza.js   layers on the board         kitchen.js  the oven sequence
//   serve.js   box, stamp, cutter          steam.js, thumbs.js
import { stepClock } from './clock.js';
import { createModels } from './models/index.js';
import { createStage, POSES } from './stage/stage.js';
import { BAKE_TIME, createKitchen, STEAM_AT_END } from './world/kitchen.js';
import { createPizza } from './world/pizza.js';
import { createServe } from './world/serve.js';
import { createSteam } from './world/steam.js';
import { createThumbs } from './world/thumbs.js';
import { clamp, createTrack, lerp, seg } from './world/track.js';
import { ease } from './clock.js';

const VIEWS = {
  ...POSES,
  // box and cutter stand in front of the board, so the group stays narrow enough for a phone
  name: { el: 47, az: 0, w: 5.75, d: 7.5, h: 0.9, x: 0.14, y: 0.2, z: 1.15 },
  done: { el: 47, az: 0, w: 5.75, d: 7.5, h: 0.9, x: 0.14, y: 0.2, z: 1.15 },
};
const RAW = ['dough', 'sauce', 'cheese', 'toppings'];

/** opts: { reduced, maxDpr, fixedDpr, still }. still = no idle motion. */
export function createWorld(canvas, { reduced = false, maxDpr, fixedDpr, still = false } = {}) {
  const stage = createStage(canvas, { reduced, maxDpr, fixedDpr });
  const models = createModels();
  const changed = () => stage.invalidate();
  const pizza = createPizza(models, stage.food, { reduced, changed });
  const kitchen = createKitchen(models, stage, pizza);
  const serve = createServe(models, stage, { reduced, thump: () => pizza.poke(0.8) });
  const steam = createSteam(stage.food);
  const thumb = createThumbs(models, stage, pizza);

  /* ---- camera ---- */
  const eye = { x: 0, z: 0, ...VIEWS.dough };
  const camera = createTrack({ reduced });
  let sized = false;
  function look(pose) {
    Object.assign(eye, pose);
    if (!sized) return;
    stage.setPose(eye, 0);
    // low views see the far edge of the table: pull the haze in front of it
    const { fog } = stage.bg, low = clamp((34 - eye.el) / 12), reach = stage.camera.position.length() + 26;
    fog.far = lerp(fog.far, Math.min(fog.far, reach), low);
    fog.near = lerp(fog.near, Math.min(fog.near, reach * 0.6), low);
  }
  function glide(name, dur) {
    const from = { ...eye }, to = { x: 0, z: 0, ...VIEWS[name] };
    return camera.run(dur, (t) => {
      const k = seg(t, 0, dur), pose = {};
      for (const key in to) pose[key] = lerp(from[key], to[key], k);
      look(pose);
    });
  }

  /* ---- big moves: bake and reset share one track, so one always replaces the other ---- */
  const show = createTrack({ reduced });
  let act = null; // 'bake' | 'reset' | null
  let step = 'dough';
  let steamFrom = null; // steam's age is steamAge(); null = none
  let steamAge = 0;
  const raw = () => pizza.setCooked({ bake: 0, melt: 0, cuts: 0 });
  const cooked = () => pizza.cook.cuts === 1;
  function setSteam(age) { steamFrom = age; steamAge = age ?? 0; steam.at(age); changed(); }

  function endAct() { act = null; }
  /** Bring a half-done bake or reset to rest at once. */
  function settleAct() { if (act) show.finish(); }

  function bake() {
    if (act === 'bake') return show.promise;
    if (act) settleAct();
    if (!pizza.want.dough || cooked()) return Promise.resolve(false);
    act = 'bake';
    step = 'bake';
    camera.drop();
    serve.set(false);
    const from = { ...eye }, yaw0 = turn.yaw, yaw1 = Math.round(turn.yaw / (2 * Math.PI)) * 2 * Math.PI;
    turn.speed = turn.pending = 0;
    turn.held = false;
    let settled = false;
    const end = (t) => {
      look(kitchen.bakeAt(t, from));
      if (t >= BAKE_TIME) {
        kitchen.rest();
        setYaw(0);
        setSteam(STEAM_AT_END);
        endAct();
      }
    };
    if (reduced) {
      // no trip to the oven: the pizza turns golden where it lies
      return show.run(BAKE_TIME, (t) => {
        if (t >= BAKE_TIME) { pizza.finish(); end(t); return; }
        const k = t / BAKE_TIME;
        pizza.setCooked({ bake: k, melt: k, cuts: k });
        setYaw(lerp(yaw0, yaw1, k));
        const pose = {};
        for (const key in from) pose[key] = lerp(from[key], VIEWS.reveal[key] ?? 0, k);
        look(pose);
      }, { real: 0.5 });
    }
    return show.run(BAKE_TIME, (t) => {
      // late toppings may still land while the peel comes in
      if (t > 1 && !settled) { settled = true; pizza.finish(); }
      setYaw(lerp(yaw0, yaw1, seg(t, 0, 0.5)));
      end(t);
      const age = t - (BAKE_TIME - STEAM_AT_END);
      if (t < BAKE_TIME) { steamAge = Math.max(0, age); steam.at(age > 0 ? age : null, pizza.root); }
    });
  }

  function reset() {
    if (act === 'reset') return show.promise;
    show.drop();
    camera.drop();
    act = 'reset';
    step = 'dough';
    serve.set(false);
    turn.speed = turn.pending = 0;
    const from = { ...eye }, rig = { ...kitchen.rig }, yaw0 = turn.yaw;
    const to = { x: 0, z: 0, ...VIEWS.dough };
    const away = 0.32, total = 1.05;
    let swapped = false;
    setSteam(null);
    return show.run(total, (t) => {
      if (t < away) pizza.setGone(seg(t, 0, away, ease.in));
      else {
        if (!swapped) { swapped = true; pizza.jump(); raw(); setYaw(0); }
        pizza.setGone(1 - ease.back(clamp((t - away) / (total - away))));
      }
      if (!swapped) setYaw(yaw0);
      kitchen.calm(seg(t, 0, total), rig, t < away);
      const pose = {};
      for (const key in to) pose[key] = lerp(from[key], to[key], seg(t, 0, total));
      look(pose);
      if (t >= total) { pizza.setGone(0); kitchen.rest(); serve.setName(''); endAct(); }
    });
  }

  function goto(next) {
    if (!VIEWS[next] || next === 'bake') return Promise.resolve(false); // bake() moves the camera itself
    if (act === 'reset') { if (next === 'dough') return show.promise; settleAct(); }
    const wantsRaw = RAW.includes(next);
    if (act === 'bake') {
      if (wantsRaw) { show.drop(); endAct(); kitchen.rest(); } else settleAct();
    }
    if (wantsRaw && pizza.cook.bake > 0) { raw(); setSteam(null); }
    if (!wantsRaw && !cooked() && pizza.want.dough) { pizza.finish(); pizza.setCooked({ bake: 1, melt: 1, cuts: 1 }); setSteam(STEAM_AT_END); }
    step = next;
    const served = serve.set(next === 'name' || next === 'done');
    const stamped = next === 'done' ? serve.stamp() : null;
    return Promise.all([glide(next, wantsRaw ? 0.9 : 1.1), served, stamped]).then((r) => r[0]);
  }

  function apply(order, at = order?.step ?? 'dough') {
    show.drop(); endAct(); camera.drop();
    kitchen.rest();
    pizza.setGone(0);
    raw();
    pizza.jump(order ?? {});
    turn.speed = turn.pending = 0;
    setYaw(0);
    const next = at === 'bake' ? 'toppings' : VIEWS[at] ? at : 'dough';
    const done = !RAW.includes(next);
    if (done) pizza.setCooked({ bake: 1, melt: 1, cuts: 1 });
    setSteam(done ? STEAM_AT_END : null);
    step = at;
    serve.setName(order?.name ?? '');
    serve.set(next === 'name' || next === 'done');
    if (next === 'done') serve.stamp();
    serve.finish();
    look({ x: 0, z: 0, ...VIEWS[next] });
    pizza.finish();
  }

  /* ---- turning by hand ---- */
  const turn = { yaw: 0, speed: 0, pending: 0, held: false };
  function setYaw(y) { turn.yaw = y; stage.turntable.rotation.y = y; changed(); }
  function bindDrag(el) {
    let id = null, x = 0;
    el.style.touchAction = 'none';
    const down = (e) => {
      if (id !== null || act || (e.pointerType === 'mouse' && e.button !== 0)) return;
      id = e.pointerId; x = e.clientX;
      turn.held = true; turn.speed = 0;
      try { el.setPointerCapture(id); } catch { /* a pointer that is already gone */ }
    };
    const move = (e) => {
      if (e.pointerId !== id) return;
      turn.pending += ((e.clientX - x) / Math.max(200, Math.min(stage.view.rect.w, stage.view.rect.h * 1.2))) * 2.6;
      x = e.clientX;
    };
    const up = (e) => { if (e.pointerId === id) { id = null; turn.held = false; } };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, up);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.removeEventListener(type, up);
    };
  }
  function tickTurn(dt) {
    if (act) { turn.pending = turn.speed = 0; return; }
    if (turn.pending || turn.held) {
      const by = turn.pending;
      turn.pending = 0;
      if (dt > 0) turn.speed = lerp(turn.speed, clamp(by / dt, -14, 14), 0.45);
      if (by) setYaw(turn.yaw + by);
      if (reduced) turn.speed = 0;
    } else if (turn.speed) {
      setYaw(turn.yaw + turn.speed * dt);
      turn.speed *= Math.exp(-dt * 3.4);
      if (Math.abs(turn.speed) < 0.03) turn.speed = 0;
    }
  }

  /* ---- frame ---- */
  const { info } = stage.renderer;
  info.autoReset = false; // one frame is several passes; count them together
  let last = { calls: 0, triangles: 0 };
  let warm = false;

  return {
    stage,
    set(kind, id) { if (act === 'reset') settleAct(); return pizza.set(kind, id ?? null); },
    toggle(id, on) { if (act === 'reset') settleAct(); return pizza.toggle(id, on); },
    goto, bake, reset, apply, thumb, bindDrag,
    skipBake() { if (act === 'bake') show.finish(); },
    setName(text) { serve.setName(text); },
    stamp() { return serve.stamp(); },
    resize(W, H, rect) {
      if (sized && stage.view.W === W && stage.view.H === H) Object.assign(stage.view, { rect: rect ?? { x: 0, y: 0, w: W, h: H } });
      else stage.resize(W, H, rect);
      sized = true;
      look({});
    },
    tick(dt) {
      stepClock(dt);
      tickTurn(dt);
      const idle = !still && !reduced && !act;
      pizza.tick(dt, idle);
      if (steamFrom !== null && !act) {
        if (!still) steamAge += dt;
        if (steam.at(steamAge)) { if (!still) changed(); } else { steamFrom = null; changed(); }
      }
      stage.watch(dt);
    },
    render(force = false) {
      if (!warm) { // build hidden things' shaders now, not in the middle of the bake
        warm = true;
        for (const scene of [stage.main, stage.bg]) stage.renderer.compile(scene, stage.camera);
      }
      info.reset();
      const drew = stage.render(force);
      if (drew) last = { calls: info.render.calls, triangles: info.render.triangles };
      return drew;
    },
    stats: () => ({ ...last, pieces: pizza.count() }),
    /** For tests: what is wanted, what is on screen, and whether anything still moves. */
    peek: () => ({
      want: { ...pizza.want, toppings: [...pizza.want.toppings] },
      shown: pizza.shown(), cook: { ...pizza.cook }, step, act, eye: { ...eye }, yaw: turn.yaw,
      served: serve.out, stamped: serve.stamped,
      busy: !!act || camera.busy || pizza.busy || serve.busy || !!turn.speed,
    }),
    pizza, models, kitchen,
  };
}
