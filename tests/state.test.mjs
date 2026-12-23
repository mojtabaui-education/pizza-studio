import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, createOrder, graphemes, parseDemo } from '../src/state.js';
import { NAME_DEFAULT, NAME_MAX, OPTIONS, STEPS } from '../src/data.js';

const at = (step) => {
  const o = createOrder();
  const pick = { dough: 'classic', sauce: 'tomato', cheese: 'four' };
  while (o.step !== step) {
    if (pick[o.step]) o.pick(o.step, pick[o.step]);
    if (!(o.step === 'bake' ? o.baked() : o.next())) throw new Error('stuck at ' + o.step);
  }
  return o;
};

test('starts empty on the dough step', () => {
  const o = createOrder();
  assert.deepEqual([o.step, o.dough, o.sauce, o.cheese, o.toppings, o.name], ['dough', null, null, null, [], NAME_DEFAULT]);
});

test('dough, sauce and cheese hold one choice', () => {
  for (const kind of ['dough', 'sauce', 'cheese']) {
    const o = at(kind);
    for (const { id } of OPTIONS[kind]) { assert.equal(o.pick(kind, id), true); assert.equal(o[kind], id); }
    assert.equal(typeof o[kind], 'string');
  }
});

test('no step is passed without its choice', () => {
  for (const kind of ['dough', 'sauce', 'cheese']) {
    const o = createOrder();
    while (o.step !== kind) { o.pick(o.step, OPTIONS[o.step][0].id); o.next(); }
    assert.equal(o.canNext, false);
    assert.equal(o.next(), false);
    assert.equal(o.step, kind);
    o.pick(kind, OPTIONS[kind][0].id);
    assert.equal(o.canNext, true);
    assert.equal(o.next(), true);
  }
});

test('toppings are optional', () => {
  const o = at('toppings');
  assert.equal(o.canNext, true);
  assert.equal(o.next(), true);
  assert.equal(o.step, 'bake');
});

test('unknown ids and wrong-step picks change nothing', () => {
  const o = createOrder();
  let calls = 0;
  o.on(() => calls++);
  for (const [k, id] of [['dough', 'x'], ['dough', null], ['dough', 'toString'], ['sauce', 'tomato'], ['toppings', 'olive'], ['step', 'done'], ['name', 'x'], ['__proto__', 'x']]) {
    assert.equal(o.pick(k, id), false, `${k}/${id}`);
  }
  assert.equal(o.toggle('olive'), false);
  assert.equal(calls, 0);
  const t = at('toppings');
  assert.equal(t.toggle('pineapple'), false);
  assert.equal(t.toggle(undefined), false);
  assert.deepEqual(t.toppings, []);
});

test('toppings: at most five, no repeats, in the order picked', () => {
  const o = at('toppings');
  const ids = OPTIONS.toppings.map((t) => t.id).reverse();
  for (const id of ids) assert.equal(o.toggle(id), true);
  assert.deepEqual(o.toppings, ids);
  assert.equal(o.toggle(ids[0]), false);
  assert.equal(o.toggle(ids[0]), true);
  assert.deepEqual(o.toppings, [...ids.slice(1), ids[0]]);
  let a = 7;
  for (let i = 0; i < 500; i++) {
    a = (a * 48271) % 2147483647;
    o.toggle(ids[a % 5]);
    assert.ok(o.toppings.length <= 5);
    assert.equal(new Set(o.toppings).size, o.toppings.length);
  }
});

test('the toppings list handed out cannot change the order', () => {
  const o = at('toppings');
  o.toppings.push('olive');
  assert.deepEqual(o.toppings, []);
});

test('back keeps every choice', () => {
  const o = at('toppings');
  o.toggle('basil');
  while (o.back());
  assert.equal(o.step, 'dough');
  assert.deepEqual([o.dough, o.sauce, o.cheese, o.toppings], ['classic', 'tomato', 'four', ['basil']]);
  o.pick('dough', 'thin');
  assert.deepEqual([o.sauce, o.cheese, o.toppings], ['tomato', 'four', ['basil']]);
});

test('bake is left only through baked(), and cannot be undone', () => {
  const o = at('bake');
  assert.equal(o.canNext, false);
  assert.equal(o.next(), false);
  assert.equal(o.back(), false);
  assert.equal(o.baked(), true);
  assert.equal(o.step, 'name');
  assert.equal(o.baked(), false);
  assert.equal(o.back(), false);
  assert.equal(o.stamp(), true);
  assert.equal(o.step, 'done');
  assert.equal(o.next(), false);
  assert.equal(o.rename('late'), NAME_DEFAULT);
  o.reset();
  assert.deepEqual([o.step, o.dough, o.toppings, o.name], ['dough', null, [], NAME_DEFAULT]);
});

test('listeners hear changes only, and can leave', () => {
  const o = createOrder();
  let calls = 0;
  const off = o.on(() => calls++);
  o.pick('dough', 'thin'); o.pick('dough', 'thin');
  assert.equal(calls, 1);
  off();
  o.next();
  assert.equal(calls, 1);
});

test('names', () => {
  const same = ['پیتزای جمعه', 'می‌خوام', 'Pizza 2', 'پیتزا 🍕', '👨‍👩‍👧‍👦'];
  for (const n of same) assert.equal(cleanName(n), n);
  for (const n of ['', '   ', '\u200c', '\u200c \u200c', '\u202e', '\n\t', '\u200d', '\u0301', null, undefined]) assert.equal(cleanName(n), NAME_DEFAULT, JSON.stringify(n));
  assert.equal(cleanName('  پیتزای   من \n'), 'پیتزای من');
  assert.equal(cleanName('\u202eabc\u202c\u2066d\u2069\u200f\u061c\u0000e\u0007'), 'abcde');
  assert.equal(cleanName('a\nb'), 'a b');
  assert.equal(cleanName('a\ud800b'), 'ab');
  assert.equal(cleanName('می\u200c\u200c\u200cخوام\u200c'), 'می\u200cخوام');
  assert.equal(cleanName(42), '42');
});

test('names stop at 20 graphemes and never cut one', () => {
  const family = '👨‍👩‍👧‍👦';
  assert.equal(cleanName(family.repeat(30)), family.repeat(NAME_MAX));
  assert.equal(cleanName('پ'.repeat(200)), 'پ'.repeat(NAME_MAX));
  assert.equal(graphemes(cleanName('🇮🇷'.repeat(25))).length, NAME_MAX);
  assert.equal(cleanName('a'.repeat(19) + ' bcd'), 'a'.repeat(19));
  assert.ok(cleanName('e' + '\u0301'.repeat(5000)).length <= 5);
  for (const n of ['پیتزای جمعه', family.repeat(30), ' a  b ', '\u202e🍕\u200c']) assert.equal(cleanName(cleanName(n)), cleanName(n));
});

test('demo addresses', () => {
  assert.equal(parseDemo(''), null);
  assert.equal(parseDemo('?demo=nope'), null);
  for (const s of STEPS) assert.equal(parseDemo(`?demo=${s.id}`).order.step, s.id);
  const dough = parseDemo('?demo=dough');
  assert.equal(dough.order.dough, null);
  const r = parseDemo('?demo=reveal&dough=thin&sauce=alfredo&cheese=four&toppings=pepperoni,basil,basil,x&name=%D9%85%D9%86');
  assert.equal(r.step, 'reveal');
  assert.deepEqual([r.order.step, r.order.dough, r.order.sauce, r.order.cheese, r.order.toppings, r.order.name], ['bake', 'thin', 'alfredo', 'four', ['pepperoni', 'basil'], 'من']);
  assert.deepEqual(parseDemo('?demo=done&toppings=').order.toppings, []);
  assert.equal(parseDemo('?demo=done&dough=bad').order.dough, 'classic');
  const jump = parseDemo('?demo=dough&cheese=four').order;
  assert.deepEqual([jump.dough, jump.sauce, jump.cheese], ['classic', 'tomato', 'four']);
  assert.equal(parseDemo('?demo=bake&t=2.5').t, 2.5);
  assert.equal(parseDemo('?demo=bake').t, null);
  assert.equal(parseDemo('?demo=name&still').still, true);
});
