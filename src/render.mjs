// Renders a take film.mjs recorded.
// - The camera eases between the framings the take asked for (focus). A framing is widened to the output's shape and
//   never closer than one device pixel of the take to a pixel of the output, so nothing is enlarged.
// - The pointer is drawn here, at every output frame from where the take says it was, so it moves smoothly however
//   few frames the page gave, and stays one size however close the camera is.
// - What the take skipped is left out.
import { readFileSync, writeFileSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, extname } from 'node:path';
import { rates, describe } from './rate.mjs';
import { pngSize, sized } from './png.mjs';
import { settings, defaults } from './settings.mjs';

const LONG = +(process.env.ROSTRUM_LONG_GRAPH || 100_000);

// The output's size from '1920x1200' or a width alone ('1920'): the take's shape, 1920 wide unless given, and even
// both ways, as H.264 needs.
export function outputSize({ width, height }, size = '1920') {
  const [w, h] = String(size).split('x').map(Number), even = n => 2 * Math.round(n / 2);
  const OW = even(w), OH = even(h || OW * height / width);
  if (Math.abs(OH - OW * height / width) > 1) throw new Error(`The output must be the take's shape, ${width}:${height}`);
  return [OW, OH];
}

// What ffmpeg is told for a take, an output size and a rate. `camera` and `pointer` are as in settings.mjs.
export function plan(take, { width: OW, height: OH, fps, camera: cam, pointer: hand }) {
  const { pad, closest } = { ...defaults.camera, ...cam }, { size: drawn } = { ...defaults.pointer, ...hand };
  const { dpr, width, height, frames, pointer, presses, camera, skips, start, end } = take, FW = width * dpr, FH = height * dpr;

  // The stretches kept, in the take's time, and the take's time at each output frame.
  const kept = []; let from = start;
  for (const [a, b] of skips) { kept.push([from, a]); from = b ?? end; }
  kept.push([from, end]);
  const times = [];
  for (const [a, b] of kept) for (let t = a; t < b; t += 1000 / fps) times.push(t);

  // A framing in device pixels: padded, widened to the output's shape, kept inside the window.
  const full = { x: 0, y: 0, w: FW, h: FH };
  // Following an action goes no closer than `closest` times the window's size, however sharp the take; a framing
  // asked for may.
  function framing(rect, follow) {
    if (!rect) return full;
    const shape = OW / OH, least = follow ? Math.max(OW, FW / closest) : OW; let w = rect.w * dpr * pad, h = rect.h * dpr * pad;
    if (w / h < shape) w = h * shape; else h = w / shape;
    if (w < least) { w = least; h = w / shape; }
    if (w > FW) { w = FW; h = w / shape; } if (h > FH) { h = FH; w = h * shape; }
    const cx = (rect.x + rect.w / 2) * dpr, cy = (rect.y + rect.h / 2) * dpr;
    return { x: Math.min(FW - w, Math.max(0, cx - w / 2)), y: Math.min(FH - h, Math.max(0, cy - h / 2)), w, h };
  }
  const ease = k => k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2, mix = (a, b, k) => a + (b - a) * k;
  // The camera's moves, counted in output frames so that a move carries on across a skip: each starts from wherever the
  // camera had got to. ffmpeg's zoompan is given the same sums (expr), so the pointer drawn here lands where it zooms.
  const moves = [{ n: 0, d: 1, was: full, goal: full }];
  const cameraAt = on => { let m = moves[0]; for (const next of moves) if (next.n <= on) m = next; const k = ease(Math.min(1, Math.max(0, (on - m.n) / m.d))); return { x: mix(m.was.x, m.goal.x, k), y: mix(m.was.y, m.goal.y, k), w: mix(m.was.w, m.goal.w, k) }; };
  // A following camera stays where it is when both framings are the whole window, and while what is acted on is in
  // the frame: anywhere in a framing the take asked for, and away from the edge of one the camera chose.
  const whole = g => g.w > FW - 1;
  const shows = (g, r, margin) => r.x * dpr >= g.x + g.w * margin - 1 && (r.x + r.w) * dpr <= g.x + g.w * (1 - margin) + 1 && r.y * dpr >= g.y + g.h * margin - 1 && (r.y + r.h) * dpr <= g.y + g.h * (1 - margin) + 1;
  for (const c of camera) {
    // follow() hands the camera back: the framing it is on is no longer one the take asked for.
    if (c.release) { moves.at(-1).asked = false; continue; }
    const goal = framing(c.rect, c.follow), last = moves.at(-1), now = last.goal;
    if (c.follow && (last.asked ? c.rect ? shows(now, c.at ?? c.rect, 0) : whole(now) : whole(now) ? whole(goal) : c.rect && shows(now, c.at ?? c.rect, .05))) continue;
    let n = times.findIndex(t => t >= c.t); if (n < 0) n = times.length; if (n <= last.n) n = last.n + 1;
    // A move of no length is a cut: the camera is there at the frame it is asked for.
    moves.push({ n, d: Math.max(1, Math.round(c.ms / 1000 * fps)), was: c.ms ? cameraAt(n) : goal, goal, asked: !c.follow });
  }
  const expr = key => moves.reduce((rest, m, i) => { const k = `clip((on-${m.n})/${m.d},0,1)`, e = `if(lt(${k},0.5),4*pow(${k},3),1-pow(2-2*${k},3)/2)`, v = `${m.was[key].toFixed(2)}+${(m.goal[key] - m.was[key]).toFixed(2)}*${e}`; return i ? `if(lt(on,${m.n}),${rest},${v})` : v; }, '');

  let p = 0;
  function pointerAt(t) {
    while (p + 1 < pointer.length && pointer[p + 1].t <= t) p++;
    const a = pointer[p], b = pointer[p + 1]; if (!b || t <= a.t) return a;
    const k = Math.min(1, (t - a.t) / (b.t - a.t)); return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) };
  }
  // The page frame showing at each output frame, as a list of files with how long each stays, and where the two
  // pointers go at each output frame (the one not showing, off the frame).
  const mark = Math.round(64 * OW / width * drawn), pointers = [], list = ['ffconcat version 1.0']; let f = 0, run = 0, last = null;
  times.forEach((t, i) => {
    while (f + 1 < frames.length && frames[f + 1].t <= t) f++;
    if (frames[f].file !== last) { if (last) list.push(`file ${last}`, `duration ${run / fps}`); last = frames[f].file; run = 0; }
    run++;
    const c = cameraAt(i), h = c.w * FH / FW, at = pointerAt(t);
    pointers.push({ x: Math.round((at.x * dpr - c.x) / c.w * OW - mark / 2), y: Math.round((at.y * dpr - c.y) / h * OH - mark / 2), pressed: presses.some(s => t >= s.down && t <= (s.up ?? s.down) + 90) });
  });
  list.push(`file ${last}`, `duration ${run / fps}`, `file ${last}`);
  // A value for each output frame as an expression of the frame's time, t: a search down runs of equal values, so
  // ffmpeg's overlay places each pointer from the frame it is drawing. (Commands sent on the way to the overlay arrive in
  // bursts while a page frame is held, and the pointer jumps ahead; and the overlay's count of frames starts at 1.)
  const byFrame = values => {
    const runs = []; values.forEach((v, n) => { if (runs.at(-1)?.v !== v) runs.push({ n, v }); });
    const pick = (a, b) => { if (a === b) return String(runs[a].v); const mid = (a + b) >> 1; return `if(lt(t,${((runs[mid + 1].n - .5) / fps).toFixed(5)}),${pick(a, mid)},${pick(mid + 1, b)})`; };
    return pick(0, runs.length - 1);
  };
  const off = -999, placed = { up: byFrame(pointers.map(p => p.pressed ? off : p.x)), down: byFrame(pointers.map(p => p.pressed ? p.x : off)), y: byFrame(pointers.map(p => p.y)) };
  return { times, moves, cameraAt, expr, mark, pointers, pointer: placed, list };
}

// Reads a take and checks its frames, then writes what ffmpeg reads beside them. Gives ffmpeg's inputs and the filter
// graph up to the finished picture, [v].
function prepare(dir, size, fps, { camera, pointer: hand }) {
  const take = JSON.parse(readFileSync(join(dir, 'take.json'), 'utf8')), [OW, OH] = outputSize(take, size), FW = take.width * take.dpr, FH = take.height * take.dpr;
  if (!take.frames.length) throw new Error(`${dir} has no frames`);
  // A frame of another size would be stretched to fit, and the pointer would miss what it points at.
  const head = file => { const fd = openSync(join(dir, file), 'r'), b = Buffer.alloc(24); readSync(fd, b, 0, 24, 0); closeSync(fd); return b; };
  const wrong = take.frames.filter(f => !sized(head(f.file), FW, FH));
  if (wrong.length) throw new Error(`${wrong.length} of the take's ${take.frames.length} frames are ${pngSize(head(wrong[0].file)).join('x')}, not ${FW}x${FH} (the first is ${wrong[0].file}): record the take again`);
  const planned = plan(take, { width: OW, height: OH, fps, camera, pointer: hand }), { expr, mark, pointer, list } = planned;
  writeFileSync(join(dir, 'render.ffconcat'), list.join('\n'));
  return { take, OW, OH, ...planned,
    inputs: ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'render.ffconcat', '-loop', '1', '-i', 'pointer.png', '-loop', '1', '-i', 'pointer-down.png'],
    graph: `[0:v]fps=${fps},zoompan=z='${FW}/(${expr('w')})':x='${expr('x')}':y='${expr('y')}':d=1:s=${OW}x${OH}:fps=${fps},setsar=1[page];[1:v]scale=${mark}:${mark}:flags=lanczos[up];[2:v]scale=${mark}:${mark}:flags=lanczos[down];[page][up]overlay=x='${pointer.up}':y='${pointer.y}':eval=frame:format=rgb[a];[a][down]overlay=x='${pointer.down}':y='${pointer.y}':eval=frame:format=rgb` };
}
// ffmpeg runs in the take's directory, so no path has to be escaped for its filter graph. A graph too long for one
// argument (a long take's pointer has many positions) is read from a file, which needs ffmpeg 7 or later.
function ffmpeg(dir, inputs, graph, output) {
  const long = graph.length > LONG; if (long) writeFileSync(join(dir, 'render.graph'), graph);
  const args = [...inputs, ...(long ? ['-/filter_complex', 'render.graph'] : ['-filter_complex', graph]), ...output];
  try { execFileSync('ffmpeg', args, { cwd: dir, stdio: 'inherit' }); }
  catch (e) { throw e.code === 'ENOENT' ? new Error('Rendering needs ffmpeg, which was not found on the PATH') : e; }
}

// How each kind of clip ends the filter graph, and what it is encoded with for a quality `crf` on H.264's scale.
const kinds = {
  '.mp4': { graph: 'format=yuv420p', codec: crf => ['-c:v', 'libx264', '-crf', String(crf), '-preset', 'slow', '-movflags', '+faststart'] },
  // VP9's scale runs to 63 where H.264's runs to 51, so crf is moved to the same place on it: 16 is 20. With no
  // bitrate (-b:v 0), the quality alone sets the size.
  '.webm': { graph: 'format=yuv420p', codec: crf => ['-c:v', 'libvpx-vp9', '-crf', String(Math.round(crf * 63 / 51)), '-b:v', '0', '-row-mt', '1', '-cpu-used', '2'] },
  // A GIF has 256 colours, chosen from the whole clip once it has all gone through; each frame is then drawn in them.
  '.gif': { graph: 'split[all][each];[all]palettegen[colours];[each][colours]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle', codec: () => ['-loop', '0'] },
};

// Writes the clip to `out`, an .mp4 (H.264), a .webm (VP9) or a .gif. `size` is '1920x1200' or a width; `crf` sets
// the quality (lower is better). What is not given is as the settings have it (settings.mjs), which `camera`,
// `pointer` and `clip` also set; but a GIF is 800 wide at 15 frames a second unless given, since one the size and
// rate of a video is too large to put in a README.
export function render(dir, out, options = {}) {
  const type = extname(out).toLowerCase(), kind = kinds[type], gif = type === '.gif';
  if (!kind) throw new Error(`${out}: a clip is written as .mp4, .webm or .gif`);
  const set = settings(options), { size = gif ? '800' : String(set.clip.width), fps = gif ? 15 : set.clip.fps, crf = process.env.CRF || set.clip.crf, quiet = false } = options;
  const { take, OW, OH, times, inputs, graph } = prepare(dir, size, fps, set);
  // The pointers' pictures loop for ever, so the graph ends only where it is trimmed: a GIF's colours wait for its end.
  ffmpeg(dir, inputs, `${graph},trim=end_frame=${times.length},${kind.graph}[v]`, ['-map', '[v]', '-frames:v', String(times.length), '-r', String(fps), ...kind.codec(crf), '-an', resolve(out)]);
  const done = { out, width: OW, height: OH, seconds: times.length / fps, bytes: statSync(out).size, rates: rates(take) };
  if (!quiet) console.log(`${out} ${OW}x${OH}, ${done.seconds.toFixed(1)} seconds, ${done.bytes} bytes; the page gave ${describe(done.rates)}`);
  return done;
}

// The clip's frames worth a still unless told otherwise: the start, each mark, and the end. An action's still is
// taken just before the next mark begins, so it shows what the action led to; one before a new page is the last of
// the old page; and a moment the take named (mark()) is as it was then.
function moments({ marks = [], end }, times) {
  const last = times.length - 1, frameAt = t => { const n = times.findIndex(at => at >= t); return n < 0 ? last : n; };
  const marked = marks.map((m, i) => { const next = marks[i + 1]; return { n: m.at ? frameAt(m.t) : next?.page ? Math.max(0, frameAt(next.from) - 1) : frameAt(Math.max(m.t, (next?.from ?? end) - 100)), label: m.label }; });
  return [{ n: 0, label: 'start' }, ...marked, { n: last, label: 'end' }];
}

// Writes one moment of the clip as a picture (a .png or a .jpg) the size of the clip: a poster for the video, a card
// for a post, or a close look. `at` is seconds into the clip, the label of a mark (as the sheet of stills shows it),
// 'start' or 'end'; the end unless given. `size`, `camera` and `pointer` are as render() takes them.
export function still(dir, out, options = {}) {
  const type = extname(out).toLowerCase();
  if (type !== '.png' && type !== '.jpg') throw new Error(`${out}: a still is written as .png or .jpg`);
  const set = settings(options), { at = 'end', size = String(set.clip.width), quiet = false } = options, fps = set.clip.fps;
  const { take, OW, OH, times, inputs, graph } = prepare(dir, size, fps, set), all = moments(take, times), long = times.length / fps;
  let n, label = null;
  if (typeof at === 'number') {
    if (!(at >= 0 && at <= long)) throw new Error(`The clip is ${long.toFixed(1)} seconds long: there is no moment ${at} seconds into it`);
    n = Math.min(times.length - 1, Math.round(at * fps));
  } else {
    // 'end' is the clip's end even when a mark has that label.
    const found = at === 'end' ? all.at(-1) : all.find(m => m.label === at);
    if (!found) throw new Error(`The take has no mark labelled "${at}": give seconds, 'start', 'end', or one of ${all.slice(1, -1).map(m => m.label).join(', ') || '(it has no marks)'}`);
    ({ n, label } = found);
  }
  ffmpeg(dir, inputs, `${graph},trim=end_frame=${times.length},select='eq(n,${n})'[v]`, ['-map', '[v]', '-frames:v', '1', '-update', '1', ...(type === '.jpg' ? ['-q:v', '2'] : []), resolve(out)]);
  const done = { out, width: OW, height: OH, seconds: n / fps, label };
  if (!quiet) console.log(`${out} ${OW}x${OH}, ${done.seconds.toFixed(1)} seconds into the clip${label ? `: ${label}` : ''}`);
  return done;
}

// Writes one picture (a .png; stills.png in the take unless given) of the clip's moments side by side, to check a
// take without watching it.
// - Unless told otherwise, the moments are the start, each mark, and the end (moments()).
// - With `every` (ms), they are the clip at that interval, from `from` to `to` (seconds into the clip): for what
//   happens between the marks, such as a scroll or a move of the camera.
// The stills are framed as a clip of `size` would be, each `width` wide, `columns` to a row, 8 px apart.
export function stills(dir, out = join(dir, 'stills.png'), options = {}) {
  const set = settings(options), { size = String(set.clip.width), width = 640, columns = 3, every, from = 0, to = Infinity, quiet = false } = options;
  const fps = every ? 20 : 10, { take, OW, OH, times, inputs, graph } = prepare(dir, size, fps, set), last = times.length - 1;
  const tiles = [];
  const add = (n, label) => { const same = tiles.find(t => t.n === n); if (same) same.label += `; ${label}`; else tiles.push({ n, label }); };
  if (every) for (let ms = from * 1000; ms <= Math.min(to * 1000, last / fps * 1000); ms += Math.max(50, every)) add(Math.round(ms / 1000 * fps), 'the clip');
  else for (const { n, label } of moments(take, times)) add(n, label);
  if (!tiles.length) throw new Error(`The clip is ${(times.length / fps).toFixed(1)} seconds long: nothing lies between ${from} and ${to}`);
  tiles.sort((a, b) => a.n - b.n);
  const gap = 8, height = 2 * Math.round(width * OH / OW / 2), rows = Math.ceil(tiles.length / columns);
  ffmpeg(dir, inputs, `${graph},trim=end_frame=${times.length},select='${tiles.map(t => `eq(n,${t.n})`).join('+')}',scale=${width}:${height}:flags=lanczos,tile=${columns}x${rows}:nb_frames=${tiles.length}:padding=${gap}:margin=${gap}:color=0x808080[v]`, ['-map', '[v]', '-frames:v', '1', '-update', '1', resolve(out)]);
  const done = { out, width: width * columns + gap * (columns + 1), height: height * rows + gap * (rows + 1), tiles: tiles.map((t, i) => ({ still: i + 1, seconds: t.n / fps, label: t.label })) };
  if (!quiet) { console.log(`${out} ${done.width}x${done.height}, ${columns} to a row:`); for (const t of done.tiles) console.log(`  ${String(t.still).padStart(2)}  ${t.seconds.toFixed(1).padStart(5)} s  ${t.label}`); }
  return done;
}
