import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rates } from '../src/rate.mjs';

const every = (from, to, ms) => { const out = []; for (let t = from; t < to; t += ms) out.push({ t }); return out; };

test('a take that is mostly still reports both its whole rate and its busiest second', () => {
  // Ten seconds: one frame, eight seconds of nothing, then two seconds at 50 a second.
  const frames = [{ t: 0 }, ...every(8000, 10000, 20)], r = rates({ frames, start: 0, end: 10000 });
  assert.equal(r.frames, 101);
  assert.equal(r.seconds, 10);
  assert.equal(r.overall, 10.1);
  assert.equal(r.busiest, 50);
});

test('the busiest second is found wherever it starts', () => {
  const frames = [...every(0, 5000, 500), ...every(5250, 6250, 25)];
  assert.equal(rates({ frames, start: 0, end: 7000 }).busiest, 40);
});

test('a take with no frames has no rate', () => {
  assert.deepEqual(rates({ frames: [], start: 0, end: 2000 }), { frames: 0, seconds: 2, overall: 0, busiest: 0 });
});
