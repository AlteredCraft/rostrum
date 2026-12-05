// Renders a take film.mjs recorded.
// - The camera eases between the framings the take asked for (focus). A framing is widened to the output's shape and
//   never closer than one device pixel of the take to a pixel of the output, so nothing is enlarged.
// - The pointer is drawn here, at every output frame from where the take says it was, so it moves smoothly however
//   few frames the page gave, and stays one size however close the camera is.
// - What the take skipped is left out.
import { readFileSync, writeFileSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { rates, describe } from './rate.mjs';
import { pngSize, sized } from './png.mjs';

// The output's size from '1920x1200' or a width alone ('1920'): the take's shape, 1920 wide unless given, and even
// both ways, as H.264 needs.
export function outputSize({ width, height }, size = '1920') {
  const [w, h] = String(size).split('x').map(Number), even = n => 2 * Math.round(n / 2);
  const OW = even(w), OH = even(h || OW * height / width);
  if (Math.abs(OH - OW * height / width) > 1) throw new Error(`The output must be the take's shape, ${width}:${height}`);
  return [OW, OH];
}

// What ffmpeg is told for a take, an output size and a rate.
export function plan(take, { width: OW, height: OH, fps }) {
  const { dpr, width, height, frames, pointer, presses, camera, skips, start, end } = take, FW = width * dpr, FH = height * dpr;

  // The stretches kept, in the take's time, and the take's time at each output frame.
  const kept = []; let from = start;
  for (const [a, b] of skips) { kept.push([from, a]); from = b ?? end; }
  kept.push([from, end]);
  const times = [];
  for (const [a, b] of kept) for (let t = a; t < b; t += 1000 / fps) times.push(t);

  // A framing in device pixels: padded, widened to the output's shape, kept inside the window.
  const full = { x: 0, y: 0, w: FW, h: FH };
  function framing(rect) {
    if (!rect) return full;
    const pad = 1.16, shape = OW / OH; let w = rect.w * dpr * pad, h = rect.h * dpr * pad;
    if (w / h < shape) w = h * shape; else h = w / shape;
    if (w < OW) { w = OW; h = OH; }
    if (w > FW) { w = FW; h = w / shape; } if (h > FH) { h = FH; w = h * shape; }
    const cx = (rect.x + rect.w / 2) * dpr, cy = (rect.y + rect.h / 2) * dpr;
    return { x: Math.min(FW - w, Math.max(0, cx - w / 2)), y: Math.min(FH - h, Math.max(0, cy - h / 2)), w, h };
  }
  const ease = k => k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2, mix = (a, b, k) => a + (b - a) * k;
  // The camera's moves, counted in output frames so that a move carries on across a skip: each starts from wherever the
  // camera had got to. ffmpeg's zoompan is given the same sums (expr), so the pointer drawn here lands where it zooms.
  const moves = [{ n: 0, d: 1, was: full, goal: full }];
  const cameraAt = on => { let m = moves[0]; for (const next of moves) if (next.n <= on) m = next; const k = ease(Math.min(1, Math.max(0, (on - m.n) / m.d))); return { x: mix(m.was.x, m.goal.x, k), y: mix(m.was.y, m.goal.y, k), w: mix(m.was.w, m.goal.w, k) }; };
  for (const c of camera) { let n = times.findIndex(t => t >= c.t); if (n < 0) n = times.length; if (n <= moves.at(-1).n) n = moves.at(-1).n + 1; moves.push({ n, d: Math.max(1, Math.round(c.ms / 1000 * fps)), was: cameraAt(n), goal: framing(c.rect) }); }
  const expr = key => moves.reduce((rest, m, i) => { const k = `clip((on-${m.n})/${m.d},0,1)`, e = `if(lt(${k},0.5),4*pow(${k},3),1-pow(2-2*${k},3)/2)`, v = `${m.was[key].toFixed(2)}+${(m.goal[key] - m.was[key]).toFixed(2)}*${e}`; return i ? `if(lt(on,${m.n}),${rest},${v})` : v; }, '');

  let p = 0;
  function pointerAt(t) {
    while (p + 1 < pointer.length && pointer[p + 1].t <= t) p++;
    const a = pointer[p], b = pointer[p + 1]; if (!b || t <= a.t) return a;
    const k = Math.min(1, (t - a.t) / (b.t - a.t)); return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) };
  }
  // The page frame showing at each output frame, as a list of files with how long each stays, and one line of commands
  // for each output frame: where the two pointers go (the one not showing, off the frame).
  const mark = Math.round(64 * OW / width * 1.1), cmds = [], list = ['ffconcat version 1.0']; let f = 0, run = 0, last = null;
  times.forEach((t, i) => {
    while (f + 1 < frames.length && frames[f + 1].t <= t) f++;
    if (frames[f].file !== last) { if (last) list.push(`file ${last}`, `duration ${run / fps}`); last = frames[f].file; run = 0; }
    run++;
    const c = cameraAt(i), h = c.w * FH / FW, at = pointerAt(t), px = Math.round((at.x * dpr - c.x) / c.w * OW - mark / 2), py = Math.round((at.y * dpr - c.y) / h * OH - mark / 2);
    const pressed = presses.some(s => t >= s.down && t <= (s.up ?? s.down) + 90), off = '-999';
    cmds.push(`${(i / fps).toFixed(5)} overlay@up x ${pressed ? off : px}, overlay@up y ${py}, overlay@down x ${pressed ? px : off}, overlay@down y ${py};`);
  });
  list.push(`file ${last}`, `duration ${run / fps}`, `file ${last}`);
  return { times, cameraAt, expr, mark, cmds, list };
}

// Writes the clip to `out` (an .mp4). `size` is '1920x1200' or a width; `crf` sets the quality (lower is better).
export function render(dir, out, { size, fps = 60, crf = process.env.CRF || 16, quiet = false } = {}) {
  const take = JSON.parse(readFileSync(join(dir, 'take.json'), 'utf8')), [OW, OH] = outputSize(take, size), FW = take.width * take.dpr, FH = take.height * take.dpr;
  if (!take.frames.length) throw new Error(`${dir} has no frames`);
  // A frame of another size would be stretched to fit, and the pointer would miss what it points at.
  const head = file => { const fd = openSync(join(dir, file), 'r'), b = Buffer.alloc(24); readSync(fd, b, 0, 24, 0); closeSync(fd); return b; };
  const wrong = take.frames.filter(f => !sized(head(f.file), FW, FH));
  if (wrong.length) throw new Error(`${wrong.length} of the take's ${take.frames.length} frames are ${pngSize(head(wrong[0].file)).join('x')}, not ${FW}x${FH} (the first is ${wrong[0].file}): record the take again`);
  const { times, expr, mark, cmds, list } = plan(take, { width: OW, height: OH, fps });
  writeFileSync(join(dir, 'render.ffconcat'), list.join('\n')); writeFileSync(join(dir, 'render.cmd'), cmds.join('\n'));
  // ffmpeg runs in the take's directory, so no path has to be escaped for its filter graph.
  const args = ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'render.ffconcat', '-loop', '1', '-i', 'pointer.png', '-loop', '1', '-i', 'pointer-down.png',
    '-filter_complex', `[0:v]fps=${fps},zoompan=z='${FW}/(${expr('w')})':x='${expr('x')}':y='${expr('y')}':d=1:s=${OW}x${OH}:fps=${fps},sendcmd=f=render.cmd,setsar=1[page];[1:v]scale=${mark}:${mark}:flags=lanczos[up];[2:v]scale=${mark}:${mark}:flags=lanczos[down];[page][up]overlay@up=x=-999:y=0:eval=frame:format=rgb[a];[a][down]overlay@down=x=-999:y=0:eval=frame:format=rgb,format=yuv420p[v]`,
    '-map', '[v]', '-frames:v', String(times.length), '-r', String(fps), '-c:v', 'libx264', '-crf', String(crf), '-preset', 'slow', '-movflags', '+faststart', '-an', resolve(out)];
  try { execFileSync('ffmpeg', args, { cwd: dir, stdio: 'inherit' }); }
  catch (e) { throw e.code === 'ENOENT' ? new Error('Rendering needs ffmpeg, which was not found on the PATH') : e; }
  const done = { out, width: OW, height: OH, seconds: times.length / fps, bytes: statSync(out).size, rates: rates(take) };
  if (!quiet) console.log(`${out} ${OW}x${OH}, ${done.seconds.toFixed(1)} seconds, ${done.bytes} bytes; the page gave ${describe(done.rates)}`);
  return done;
}
