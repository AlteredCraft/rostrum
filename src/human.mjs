// How a person moves a pointer and types, as times and positions with no browser in them, so a take paces itself at
// the speed it is watched at and needs no slowing afterwards. Seeded, so a take moves the same way each time.
export function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// A pointer's way from one point to another: [{ at (ms from the start), x, y }], 120 a second.
// - It takes as long as Fitts's law gives a hand for the distance and the target's width: longer to go far or to hit
//   something small. `speed` divides that time: 2 is twice as fast.
// - It speeds up and slows down as a reaching hand does (minimum jerk), which spends the last third closing in.
// - It bows a little to one side, since a wrist turns about a pivot and draws no straight lines.
export function reach(from, to, { width = 40, rand = Math.random, ms, speed = 1 } = {}) {
  const dx = to.x - from.x, dy = to.y - from.y, far = Math.hypot(dx, dy);
  if (far < 1) return [{ at: 0, ...to }];
  const took = ms ?? Math.min(1500, Math.max(260, (200 + 165 * Math.log2(far / Math.max(8, width) + 1)) * (.9 + .2 * rand())) / speed);
  const bow = far * (.03 + .06 * rand()) * (rand() < .5 ? -1 : 1), nx = -dy / far, ny = dx / far;
  const c1 = { x: from.x + dx * .3 + nx * bow, y: from.y + dy * .3 + ny * bow }, c2 = { x: from.x + dx * .72 + nx * bow * .6, y: from.y + dy * .72 + ny * bow * .6 };
  const steps = Math.max(2, Math.round(took / (1000 / 120))), out = [];
  for (let i = 1; i <= steps; i++) {
    const k = i / steps, s = 10 * k ** 3 - 15 * k ** 4 + 6 * k ** 5, r = 1 - s;
    out.push({ at: took * k, x: r ** 3 * from.x + 3 * r * r * s * c1.x + 3 * r * s * s * c2.x + s ** 3 * to.x, y: r ** 3 * from.y + 3 * r * r * s * c1.y + 3 * r * s * s * c2.y + s ** 3 * to.y });
  }
  return out;
}

// The pause before each character of a text, in ms: about `ms` a key (105 is a quick, sure typist, near 115 words a
// minute), uneven from key to key, longer into a new word, after punctuation, and for a character off the letter rows.
export function keystrokes(text, { ms = 105, rand = Math.random } = {}) {
  const chars = [...text];
  return chars.map((ch, i) => {
    const before = chars[i - 1];
    let wait = ms * (.6 + .8 * rand());
    if (before === ' ' && rand() < .35) wait += ms * (.6 + rand());
    if (before && /[.,;:?!]/.test(before)) wait += ms * (1.5 + rand());
    if (!/[a-z0-9 ]/.test(ch)) wait += ms * .7;
    return { ch, wait: Math.round(wait) };
  });
}
