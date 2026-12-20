import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { plan, outputSize, render, stills, still } from '../src/render.mjs';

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

// Four seconds in which the camera follows three actions, a new page, and a second new page.
const following = {
  ...take, skips: [], camera: [
    { t: 500, rect: { x: 600, y: 380, w: 80, h: 40 }, ms: 500, follow: true },
    { t: 1500, rect: { x: 700, y: 420, w: 60, h: 30 }, ms: 500, follow: true },
    { t: 2500, rect: { x: 1100, y: 700, w: 100, h: 40 }, ms: 500, follow: true },
    { t: 3000, rect: null, ms: 500, follow: true },
    { t: 3500, rect: null, ms: 500, follow: true },
  ],
};

test('a following camera closes in on the first action, stays while the next is in view, and moves when it is not', () => {
  const f = plan(following, { width: 1920, height: 1200, fps: 10 });
  assert.deepEqual(f.cameraAt(10), { x: 960, y: 600, w: 1920 });
  assert.deepEqual(f.cameraAt(24), { x: 960, y: 600, w: 1920 });
  assert.deepEqual(f.cameraAt(30), { x: 1920, y: 1200, w: 1920 });
  assert.deepEqual(f.cameraAt(35), { x: 0, y: 0, w: 3840 });
  // The whole window to start with, then three moves: the second action and the second new page move nothing.
  assert.deepEqual(f.moves.map(m => m.n), [0, 5, 25, 30]);
});

test('a following camera goes no closer than twice the window\'s size; a framing asked for may', () => {
  const sharp = { ...following, dpr: 4, camera: [following.camera[0]] }, size = { width: 1920, height: 1200, fps: 10 };
  assert.equal(plan(sharp, size).cameraAt(10).w, 2560);
  assert.equal(plan({ ...sharp, camera: [{ ...following.camera[0], follow: false }] }, size).cameraAt(10).w, 1920);
});

test('a framing asked for is kept while the actions after it are in view, even one as wide as what was framed', () => {
  const container = { x: 200, y: 100, w: 800, h: 500 }, row = { x: 200, y: 300, w: 800, h: 40 };
  const asked = { ...following, camera: [{ t: 500, rect: container, ms: 500 }, { t: 1500, rect: row, ms: 500, follow: true }, following.camera[2]] };
  assert.deepEqual(plan(asked, { width: 1920, height: 1200, fps: 10 }).moves.map(m => m.n), [0, 5, 25]);
});

test('the camera follows the actions again once the take hands it back', () => {
  const [first, , far] = following.camera, size = { width: 1920, height: 1200, fps: 10 };
  const wide = { ...following, camera: [first, { t: 1000, rect: null, ms: 500 }, { t: 2000, release: true, follow: true }, far] };
  assert.deepEqual(plan(wide, size).moves.map(m => m.n), [0, 5, 10, 25]);
  // A new view of a single-page app pulls a close camera back, and leaves one the take sent to the whole window alone.
  const view = { t: 1500, rect: null, ms: 500, follow: true };
  assert.deepEqual(plan({ ...following, camera: [first, view, far] }, size).moves.map(m => m.n), [0, 5, 15, 25]);
  assert.deepEqual(plan({ ...following, camera: [{ t: 500, rect: null, ms: 500 }, view, far] }, size).moves.map(m => m.n), [0, 5]);
});

test('how much is left around a framing, and how close a following camera goes, can be set', () => {
  const one = { ...following, dpr: 4, camera: [{ t: 500, rect: { x: 400, y: 300, w: 400, h: 100 }, ms: 500, follow: true }] }, size = { width: 1920, height: 1200, fps: 10 };
  assert.equal(plan(one, size).cameraAt(10).w, 2560);
  assert.equal(plan(one, { ...size, camera: { closest: 2.5 } }).cameraAt(10).w, 2048);
  assert.equal(plan(one, { ...size, camera: { closest: 4, pad: 1.5 } }).cameraAt(10).w, 2400);
  assert.equal(plan(one, { ...size, pointer: { size: 2 } }).mark, 2 * Math.round(64 * 1920 / 1280));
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
    if (!read(/\(/y)) { assert.ok(word === 'on' || word === 't', word); return on; }
    const args = [sum()]; while (read(/,/y)) args.push(sum());
    read(/\)/y); return fns[word](...args);
  };
  const value = sum(); assert.equal(i, src.length, `read all of ${src}`); return value;
}

test('the whole window, once asked for, is kept until the take asks for something else', () => {
  const [first, , far] = following.camera, corner = { x: 100, y: 100, w: 80, h: 40 };
  const wide = { ...following, camera: [first, { t: 1000, rect: null, ms: 500 }, far, { t: 3000, rect: corner, ms: 500 }, { ...far, t: 3500 }] };
  // The action after the whole window was asked for moves nothing; the one outside a close framing asked for does.
  assert.deepEqual(plan(wide, { width: 1920, height: 1200, fps: 10 }).moves.map(m => m.n), [0, 5, 10, 30, 35]);
});

test('zoompan is given the same camera the pointer is placed by', () => {
  for (let n = 0; n < p.times.length; n++) for (const key of ['x', 'y', 'w'])
    assert.ok(Math.abs(evaluate(p.expr(key), n) - p.cameraAt(n)[key]) < .05, `${key} at frame ${n}`);
});

test('the pointer is placed where the camera shows it, and swaps for the pressed one while pressed', () => {
  assert.equal(p.mark, 106);
  // Close in on the window's centre, the pointer there is at the output's centre.
  assert.deepEqual(p.pointers[15], { x: 960 - 53, y: 600 - 53, pressed: false });
  assert.deepEqual([p.pointers[4].pressed, p.pointers[5], p.pointers[7].pressed], [false, { x: 960 - 53, y: 600 - 53, pressed: true }, false]);
});

test('ffmpeg is given each pointer\'s place at every frame\'s time, the one not showing off the frame', () => {
  p.pointers.forEach((at, n) => assert.deepEqual([evaluate(p.pointer.up, n / 10), evaluate(p.pointer.down, n / 10), evaluate(p.pointer.y, n / 10)], [at.pressed ? -999 : at.x, at.pressed ? at.x : -999, at.y], `frame ${n}`));
  // A pointer that never moves needs no search.
  assert.equal(plan({ ...take, pointer: [take.pointer[0]], presses: [], camera: [] }, { width: 1920, height: 1200, fps: 10 }).pointer.y, '547');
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

// A take of two seconds: a white 640x400 page with a blue block centred at (480, 300), a red pointer and a green
// pressed one. The camera closes in on the block at the first second, and the pointer is then outside the frame.
function block(marks) {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-render-')), ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
  ffmpeg('-f', 'lavfi', '-i', 'color=white:s=640x400,drawbox=x=440:y=260:w=80:h=80:color=blue:t=fill', '-frames:v', '1', join(dir, 'f0.png'));
  ffmpeg('-f', 'lavfi', '-i', 'color=red:s=64x64', '-frames:v', '1', join(dir, 'pointer.png'));
  ffmpeg('-f', 'lavfi', '-i', 'color=lime:s=64x64', '-frames:v', '1', join(dir, 'pointer-down.png'));
  writeFileSync(join(dir, 'take.json'), JSON.stringify({
    dpr: 2, width: 320, height: 200, start: 0, end: 2000, frames: [{ t: 0, file: 'f0.png' }],
    pointer: [{ t: 0, x: 40, y: 40 }], presses: [{ down: 300, up: 400 }],
    camera: [{ t: 1000, rect: { x: 220, y: 130, w: 40, h: 40 }, ms: 50 }], skips: [], marks,
  }));
  return dir;
}
const marked = [{ from: 300, t: 400, label: 'click 40,40' }, { from: 800, t: 800, at: true, label: 'named' }, { from: 1000, t: 1050, label: 'camera on the block' }];
const probe = file => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,codec_name,width,height,pix_fmt,nb_read_frames:format=duration', '-of', 'json', file]));
const pixels = (file, w, h) => { const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 }); return (x, y, frame = 0) => { const [r, g, b] = raw.subarray(((frame * h + y) * w + x) * 3); return r > 200 && g > 200 && b > 200 ? 'white' : r > 150 && g < 100 ? 'red' : b > 150 && r < 100 ? 'blue' : `${r},${g},${b}`; }; };

test('a rendered clip shows the camera and the pointers where the plan puts them', () => {
  const dir = block();
  try {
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

    // A sheet of stills: the start, each mark as it is just before the next begins, a named moment as it was, and the end.
    const saved = JSON.parse(readFileSync(join(dir, 'take.json'), 'utf8'));
    writeFileSync(join(dir, 'take.json'), JSON.stringify({ ...saved, marks: marked }));
    const sheet = join(dir, 'stills.png'), made = stills(dir, sheet, { size: '320x200', width: 320, columns: 2, quiet: true });
    assert.deepEqual(made.tiles.map(t => [t.seconds, t.label]), [[0, 'start'], [0.7, 'click 40,40'], [0.8, 'named'], [1.9, 'camera on the block; end']]);
    // Two tiles to a row, 8 px apart and 8 px in from the edge.
    assert.deepEqual([made.width, made.height], [664, 424]);
    const png = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', sheet, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
    assert.equal(png.length, 664 * 424 * 3);
    const tile = (column, row, x, y) => { const [r, g, b] = png.subarray(((8 + row * 208 + y) * 664 + 8 + column * 328 + x) * 3); return r > 200 && g > 200 && b > 200 ? 'white' : r > 150 && g < 100 ? 'red' : b > 150 && r < 100 ? 'blue' : `${r},${g},${b}`; };
    assert.deepEqual([tile(0, 0, 40, 40), tile(0, 0, 240, 150)], ['red', 'blue']);
    assert.deepEqual([tile(1, 0, 40, 40), tile(1, 0, 240, 150), tile(1, 0, 160, 100)], ['red', 'blue', 'white']);
    assert.deepEqual([tile(0, 1, 240, 150), tile(1, 1, 160, 100)], ['blue', 'blue']);
    // The clip at an interval, for what happens between the marks.
    const strip = stills(dir, join(dir, 'strip.png'), { size: '320x200', width: 160, columns: 4, every: 500, from: .5, quiet: true });
    assert.deepEqual([strip.tiles.map(t => t.seconds), strip.width, strip.height], [[0.5, 1, 1.5], 680, 116]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the pointer is drawn where it was at each frame, however long a page frame is held', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-render-')), ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
  try {
    for (const file of ['f0.png', 'f1.png', 'f2.png']) ffmpeg('-f', 'lavfi', '-i', 'color=white:s=640x400', '-frames:v', '1', join(dir, file));
    ffmpeg('-f', 'lavfi', '-i', 'color=red:s=64x64', '-frames:v', '1', join(dir, 'pointer.png'));
    ffmpeg('-f', 'lavfi', '-i', 'color=lime:s=64x64', '-frames:v', '1', join(dir, 'pointer-down.png'));
    // Three page frames in two seconds, while the pointer crosses the window at 12 px an output frame.
    writeFileSync(join(dir, 'take.json'), JSON.stringify({
      dpr: 2, width: 320, height: 200, start: 0, end: 2000, frames: [{ t: 0, file: 'f0.png' }, { t: 700, file: 'f1.png' }, { t: 1400, file: 'f2.png' }],
      pointer: [{ t: 0, x: 40, y: 100 }, { t: 2000, x: 280, y: 100 }], presses: [], camera: [], skips: [],
    }));
    const out = join(dir, 'out.mp4'); render(dir, out, { size: '320x200', fps: 10, quiet: true });
    const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', out, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
    const red = (frame, x) => { const [r, g] = raw.subarray((frame * 200 + 100) * 320 * 3 + x * 3); return r > 150 && g < 100; };
    // The pointer is 70 px wide: red at its centre, and not 45 px to either side.
    for (const n of [1, 5, 9, 12, 17]) assert.deepEqual([red(n, 40 + 12 * n - 45), red(n, 40 + 12 * n), red(n, 40 + 12 * n + 45)], [false, true, false], `frame ${n}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a clip is written as an MP4, a WebM or a GIF, from the extension, and is as long in each', () => {
  const dir = block();
  try {
    const webm = render(dir, join(dir, 'out.webm'), { size: '320x200', fps: 10, quiet: true });
    assert.deepEqual([webm.width, webm.height, webm.seconds], [320, 200, 2]);
    assert.deepEqual(probe(webm.out).streams.map(s => [s.codec_type, s.codec_name, s.width, s.height, s.pix_fmt, s.nb_read_frames]), [['video', 'vp9', 320, 200, 'yuv420p', '20']]);
    const moving = pixels(webm.out, 320, 200);
    assert.deepEqual([moving(240, 150), moving(160, 100, 15)], ['blue', 'blue']);
    // A GIF is 800 wide at 15 frames a second unless told: the clip's settings are for video.
    const gif = render(dir, join(dir, 'out.gif'), { clip: { width: 640, fps: 30 }, quiet: true });
    assert.deepEqual([gif.width, gif.height, gif.seconds], [800, 500, 2]);
    const [stream] = probe(gif.out).streams;
    assert.deepEqual([stream.codec_name, stream.width, stream.height, stream.nb_read_frames], ['gif', 800, 500, '30']);
    // It loops forever: a NETSCAPE2.0 block with a count of 0.
    const bytes = readFileSync(gif.out), loop = bytes.indexOf('NETSCAPE2.0');
    assert.ok(loop > 0); assert.deepEqual([...bytes.subarray(loop + 11, loop + 15)], [3, 1, 0, 0]);
    const small = render(dir, join(dir, 'small.gif'), { size: '320', fps: 10, quiet: true }), drawn = pixels(small.out, 320, 200);
    assert.deepEqual([small.width, small.height, probe(small.out).streams[0].nb_read_frames], [320, 200, '20']);
    assert.deepEqual([drawn(240, 150), drawn(40, 40), drawn(160, 100, 15), drawn(40, 40, 15)], ['blue', 'red', 'blue', 'white']);
    assert.throws(() => render(dir, join(dir, 'out.mov'), { quiet: true }), /\.mp4, \.webm or \.gif/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a graph too long for one argument is read from a file, for every kind of output', async () => {
  process.env.ROSTRUM_LONG_GRAPH = '0';
  const long = await import('../src/render.mjs?long'); delete process.env.ROSTRUM_LONG_GRAPH;
  const dir = block();
  try {
    for (const kind of ['mp4', 'webm', 'gif']) assert.equal(probe(long.render(dir, join(dir, `long.${kind}`), { size: '320x200', fps: 10, quiet: true }).out).streams[0].nb_read_frames, '20', kind);
    assert.ok(existsSync(join(dir, 'render.graph')));
    assert.equal(pixels(long.still(dir, join(dir, 'long.png'), { size: '320x200', quiet: true }).out, 320, 200)(160, 100), 'blue');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a still is one moment of the clip at its full size: the end unless told, a time, or a mark as the sheet shows it', () => {
  const dir = block(marked);
  try {
    // The clip's width unless given, as a clip is.
    const end = still(dir, join(dir, 'end.png'), { clip: { width: 320 }, quiet: true }), close = pixels(end.out, 320, 200);
    assert.deepEqual([end.out, end.width, end.height, end.label], [join(dir, 'end.png'), 320, 200, 'end']);
    assert.ok(end.seconds > 1.95 && end.seconds < 2, `${end.seconds}`);
    assert.deepEqual([close(160, 100), close(40, 40)], ['blue', 'white']);
    const start = still(dir, join(dir, 'start.jpg'), { at: 0, size: '320x200', quiet: true }), whole = pixels(start.out, 320, 200);
    assert.deepEqual([probe(start.out).streams[0].codec_name, start.seconds, start.label], ['mjpeg', 0, null]);
    assert.deepEqual([whole(240, 150), whole(40, 40), whole(160, 100)], ['blue', 'red', 'white']);
    assert.deepEqual([still(dir, join(dir, 's.png'), { at: 'start', size: '320', quiet: true }).seconds, still(dir, join(dir, 'h.png'), { at: 1.5, size: '320', quiet: true }).seconds], [0, 1.5]);
    // Without an out, the sheet is written into the take.
    const sheet = stills(dir, undefined, { size: '320x200', quiet: true });
    assert.equal(sheet.out, join(dir, 'stills.png')); assert.ok(existsSync(sheet.out));
    for (const label of ['click 40,40', 'named', 'camera on the block']) {
      const one = still(dir, join(dir, 'mark.png'), { at: label, size: '320', quiet: true });
      assert.deepEqual([one.label, one.seconds.toFixed(1)], [label, sheet.tiles.find(t => t.label.startsWith(label)).seconds.toFixed(1)]);
    }
    assert.throws(() => still(dir, join(dir, 'x.png'), { at: 'clicked', quiet: true }), /click 40,40, named, camera on the block/);
    assert.throws(() => still(dir, join(dir, 'x.png'), { at: 5, quiet: true }), /2\.0 seconds long/);
    assert.throws(() => still(dir, join(dir, 'x.gif'), { quiet: true }), /\.png or \.jpg/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
