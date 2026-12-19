import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seeded, reach, keystrokes } from '../src/human.mjs';

const from = { x: 100, y: 100 }, to = { x: 1100, y: 700 };
const near = reach(from, { x: 220, y: 130 }, { width: 40, rand: seeded(1) }), far = reach(from, to, { width: 40, rand: seeded(1) });

test('a reach ends on its target and never goes back in time', () => {
  assert.deepEqual({ x: far.at(-1).x, y: far.at(-1).y }, to);
  assert.ok(far.every((p, i) => !i || p.at > far[i - 1].at));
});

test('a reach takes longer to go further or to hit something smaller', () => {
  assert.ok(far.at(-1).at > near.at(-1).at && near.at(-1).at >= 260 && far.at(-1).at <= 1500);
  const small = reach(from, to, { width: 10, rand: seeded(1) });
  assert.ok(small.at(-1).at > far.at(-1).at);
});

test('a reach at twice the speed takes half as long', () => {
  const quick = reach(from, to, { width: 40, rand: seeded(1), speed: 2 });
  assert.ok(Math.abs(quick.at(-1).at - far.at(-1).at / 2) < 1);
});

test('a reach starts and ends slowly', () => {
  const way = p => Math.hypot(p.x - from.x, p.y - from.y) / Math.hypot(1000, 600), tenth = Math.round(far.length / 10);
  assert.ok(way(far[tenth]) < .05 && way(far[far.length - 1 - tenth]) > .95);
});

test('the same seed moves the same way', () => {
  assert.deepEqual(reach(from, { x: 500, y: 300 }, { rand: seeded(7) }), reach(from, { x: 500, y: 300 }, { rand: seeded(7) }));
});

test('typing pauses before every character, unevenly, and longer after punctuation', () => {
  const text = 'why divide by the root, and not by d itself? it seems arbitrary to me', keys = keystrokes(text, { ms: 100, rand: seeded(3) });
  assert.equal(keys.map(k => k.ch).join(''), text);
  const mean = keys.reduce((s, k) => s + k.wait, 0) / keys.length;
  assert.ok(mean > 90 && mean < 170, `mean ${mean}`);
  assert.ok(new Set(keys.map(k => k.wait)).size > keys.length / 2);
  assert.ok(keys[text.indexOf(',') + 1].wait >= 150 && keys[text.indexOf('?') + 1].wait >= 150);
});

test('typing keeps characters outside the basic plane whole', () => {
  assert.deepEqual(keystrokes('√dₖ 😀').map(k => k.ch), [...'√dₖ 😀']);
});
