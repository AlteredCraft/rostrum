// Writes what the page shows beside the hero clip: where the camera is through the clip, and when each line of the
// take happens in it. Both come from the take as filmed, by the same sums the renderer uses.
// node site/clip-data.mjs <take dir> <take.mjs> <out.js>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { plan } from '../src/render.mjs';

const [dir, script, out] = process.argv.slice(2), fps = 20;
const take = JSON.parse(readFileSync(join(dir, 'take.json'), 'utf8')), FW = take.width * take.dpr, FH = take.height * take.dpr;
const { times, cameraAt } = plan(take, { width: 1920, height: 1920 * take.height / take.width, fps });
const round = n => Math.round(n * 1000) / 1000;
// The camera at each twentieth of a second, as shares of the window: left, top, width.
const camera = times.map((_, n) => { const c = cameraAt(n); return [round(c.x / FW), round(c.y / FH), round(c.w / FW)]; });
// A moment of the take as seconds into the clip, which leaves out what the take skipped.
const seconds = t => { const n = times.findIndex(at => at >= t); return (n < 0 ? times.length - 1 : n) / fps; };

// The take's lines between film() and stop(), each with the mark the same call left, in order.
const verbs = { focus: /^camera on/, click: /^click/, select: /^select/, type: /^type/, wait: /^wait for/, press: /^press/, drag: /^drag/, to: /^move/ };
const source = readFileSync(script, 'utf8').split('\n'), first = source.findIndex(l => /= await film\(/.test(l)), last = source.findIndex(l => /f\.stop\(\)/.test(l));
const marks = [...take.marks], steps = [];
for (const line of source.slice(first + 1, last)) {
  const call = line.match(/^\s*(?:await )?f\.(\w+)\(/);
  if (!call) continue;
  const at = verbs[call[1]] ? marks.findIndex(m => verbs[call[1]].test(m.label)) : -1;
  // Marks are in the order things began, which is not always the order of the lines: a wait can begin before the
  // camera move written above it.
  const mark = at < 0 ? null : marks.splice(at, 1)[0];
  steps.push({ at: mark ? round(seconds(mark.from)) : steps.at(-1)?.at ?? 0, code: line.trim().replace(/^await /, '').replace(/;$/, '') });
}
// A script, not a JSON file, so the page reads it when opened from a folder as well as from a server.
writeFileSync(out, `window.rostrumClip = ${JSON.stringify({ seconds: times.length / fps, fps, window: [take.width, take.height], camera, steps })};\n`);
console.log(`${out}: ${camera.length} camera samples, ${steps.length} steps`);
