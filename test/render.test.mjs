import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { plan, outputSize, render } from '../src/render.mjs';

// A 1280x800 window at three device pixels, four seconds long with half a second left out.
const take = {
  dpr: 3, width: 1280, height: 800, start: 0, end: 4000,
  frames: [{ t: 0, file: 'f0.png' }, { t: 1000, file: 'f1.png' }, { t: 3000, file: 'f2.png' }],
  pointer: [{ t: 0, x: 640, y: 400 }, { t: 1900, x: 640, y: 400 }, { t: 2000, x: 100, y: 100 }],
  presses: [{ down: 500, up: 600 }],
  camera: [{ t: 1000, rect: { x: 600, y: 380, w: 80, h: 40 }, ms: 500 }, { t: 3000, rect: null, ms: 500 }],
  skips: [[2000, 2500]],
};
const p = plan(take, { width: 1920, height: 1200, fps: 10 });

test('the output leaves out what the take skipped', () => {
  assert.equal(p.times.length, 35);
  assert.ok(p.times.every(t => t < 2000 || t >= 2500));
});

test('a framing is never closer than one device pixel to an output pixel, and is centred on what it frames', () => {
  assert.deepEqual(p.cameraAt(0), { x: 0, y: 0, w: 3840 });
  assert.deepEqual(p.cameraAt(15), { x: 960, y: 600, w: 1920 });
});

test('the camera eases, and carries on across a skip', () => {
  const mid = p.cameraAt(12);
  assert.ok(mid.w < 3840 && mid.w > 1920);
  // The move back to the whole window starts at the take's third second, which is output frame 25.
  assert.deepEqual(p.cameraAt(25), { x: 960, y: 600, w: 1920 });
  assert.deepEqual(p.cameraAt(30), { x: 0, y: 0, w: 3840 });
});

test('a framing at the window\'s edge stays inside the window', () => {
  const corner = plan({ ...take, camera: [{ t: 0, rect: { x: 1250, y: 780, w: 30, h: 20 }, ms: 100 }] }, { width: 1920, height: 1200, fps: 10 });
  assert.deepEqual(corner.cameraAt(5), { x: 1920, y: 1200, w: 1920 });
});

// ffmpeg's expression language, enough of it to check the sums handed to zoompan against the camera here.
function evaluate(src, on) {
  let i = 0;
  const fns = { clip: (v, a, b) => Math.min(b, Math.max(a, v)), lt: (a, b) => +(a < b), pow: Math.pow, if: (c, a, b) => (c ? a : b) };
  const read = pattern => { pattern.lastIndex = i; const found = pattern.exec(src)?.[0]; if (found) i += found.length; return found; };
  const sum = () => { let v = product(); for (;;) { if (read(/\+/y)) v += product(); else if (read(/-/y)) v -= product(); else return v; } };
  const product = () => { let v = atom(); for (;;) { if (read(/\*/y)) v *= atom(); else if (read(/\//y)) v /= atom(); else return v; } };
  const atom = () => {
    if (read(/-/y)) return -atom();
    if (read(/\(/y)) { const v = sum(); read(/\)/y); return v; }
    const word = read(/[a-z]+/y);
    if (!word) return +read(/\d+(\.\d+)?/y);
    if (!read(/\(/y)) { assert.equal(word, 'on'); return on; }
    const args = [sum()]; while (read(/,/y)) args.push(sum());
    read(/\)/y); return fns[word](...args);
  };
  const value = sum(); assert.equal(i, src.length, `read all of ${src}`); return value;
}

test('zoompan is given the same camera the pointer is placed by', () => {
  for (let n = 0; n < p.times.length; n++) for (const key of ['x', 'y', 'w'])
    assert.ok(Math.abs(evaluate(p.expr(key), n) - p.cameraAt(n)[key]) < .05, `${key} at frame ${n}`);
});

test('the pointer is placed where the camera shows it, and swaps for the pressed one while pressed', () => {
  const at = n => Object.fromEntries(p.cmds[n].split(/[ ,;]+/).reduce((all, word, i, words) => (word.startsWith('overlay@') ? [...all, [`${word.slice(8)}.${words[i + 1]}`, +words[i + 2]]] : all), []));
  assert.equal(p.mark, 106);
  // Close in on the window's centre, the pointer there is at the output's centre.
  assert.deepEqual(at(15), { 'up.x': 960 - 53, 'up.y': 600 - 53, 'down.x': -999, 'down.y': 600 - 53 });
  assert.equal(at(5)['up.x'], -999);
  assert.equal(at(5)['down.x'], 960 - 53);
  assert.equal(at(7)['down.x'], -999);
});

test('each page frame is shown for as long as it was the latest', () => {
  assert.deepEqual(p.list, ['ffconcat version 1.0', 'file f0.png', 'duration 1', 'file f1.png', 'duration 1.5', 'file f2.png', 'duration 1', 'file f2.png']);
});

test('the output takes the take\'s shape, 1920 wide unless told', () => {
  assert.deepEqual(outputSize(take), [1920, 1200]);
  assert.deepEqual(outputSize({ width: 1280, height: 720 }), [1920, 1080]);
  assert.deepEqual(outputSize(take, '1280'), [1280, 800]);
  assert.deepEqual(outputSize(take, '960x600'), [960, 600]);
  assert.deepEqual(outputSize({ width: 1000, height: 701 }, '1000'), [1000, 702]);
  assert.throws(() => outputSize(take, '1920x1080'), /shape/);
});

test('a rendered clip shows the camera and the pointers where the plan puts them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-render-')), ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
  try {
    // A white 640x400 page with a blue block centred at (480, 300), a red pointer and a green pressed one.
    ffmpeg('-f', 'lavfi', '-i', 'color=white:s=640x400,drawbox=x=440:y=260:w=80:h=80:color=blue:t=fill', '-frames:v', '1', join(dir, 'f0.png'));
    ffmpeg('-f', 'lavfi', '-i', 'color=red:s=64x64', '-frames:v', '1', join(dir, 'pointer.png'));
    ffmpeg('-f', 'lavfi', '-i', 'color=lime:s=64x64', '-frames:v', '1', join(dir, 'pointer-down.png'));
    writeFileSync(join(dir, 'take.json'), JSON.stringify({
      dpr: 2, width: 320, height: 200, start: 0, end: 2000, frames: [{ t: 0, file: 'f0.png' }],
      pointer: [{ t: 0, x: 40, y: 40 }], presses: [{ down: 300, up: 400 }],
      camera: [{ t: 1000, rect: { x: 220, y: 130, w: 40, h: 40 }, ms: 50 }], skips: [],
    }));
    const out = join(dir, 'out.mp4'), done = render(dir, out, { size: '320x200', fps: 10, quiet: true });
    assert.deepEqual([done.width, done.height, done.seconds], [320, 200, 2]);
    const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', out, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
    assert.equal(raw.length, 20 * 320 * 200 * 3);
    const colour = (frame, x, y) => { const [r, g, b] = raw.subarray((frame * 200 + y) * 320 * 3 + x * 3); return r > 200 && g > 200 && b > 200 ? 'white' : r > 150 && g < 100 ? 'red' : g > 150 && r < 100 && b < 100 ? 'green' : b > 150 && r < 100 ? 'blue' : `${r},${g},${b}`; };
    // The whole window until the camera's move at frame 10, which takes one frame: the block's centre is then the output's.
    assert.equal(colour(0, 240, 150), 'blue');
    assert.equal(colour(10, 160, 100), 'white');
    assert.equal(colour(11, 160, 100), 'blue');
    assert.equal(colour(19, 160, 100), 'blue');
    assert.equal(colour(0, 40, 40), 'red');
    assert.equal(colour(3, 40, 40), 'green');
    assert.equal(colour(5, 40, 40), 'red');
    // Close in, the pointer is outside the frame.
    assert.equal(colour(15, 40, 40), 'white');
    assert.match(readFileSync(join(dir, 'render.cmd'), 'utf8'), /overlay@up x/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
