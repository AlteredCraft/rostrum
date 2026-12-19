// The numbers that set how a take is paced and framed, in one place.
// - `defaults` holds each with the value it has unless set, and `about` says what each does.
// - A project sets its own in rostrum.json, in the directory the take or the render is run from: { "camera": { "move": 1200 } }.
// - film() and render() take the same names as options, which come before the project's.
// `rostrum settings` prints them all, with where each value came from.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const defaults = {
  pause: 450,
  camera: { move: 1000, pullBack: 750, focus: 1100, end: 1100, group: .57, pad: 1.16, closest: 2 },
  pointer: { speed: 1, size: 1.1 },
  typing: { ms: 105 },
  clip: { width: 1920, fps: 60, crf: 16 },
};

export const about = {
  'pause': 'ms between one action and the next; half as much again before the first, three times as much at the end. 0 leaves all timing to the take. (film)',
  'camera.move': 'ms the camera takes to move to what is acted on. Higher is slower. (film)',
  'camera.pullBack': 'ms it takes to pull back to the whole window before the page scrolls, or when a single-page app goes to another path. (film)',
  'camera.focus': 'ms a move asked for with f.focus() takes when the take gives none. (film)',
  'camera.end': 'ms the last pull back to the whole window takes, before the take stops. (film)',
  'camera.group': 'what is acted on is framed with the largest box around it no more than this share of the window each way. (film)',
  'camera.pad': 'room left around what is framed: 1 is none, 1.16 is 8% on each side. (render)',
  'camera.closest': 'a following camera shows the window at no more than this many times its size. (render)',
  'pointer.speed': 'how fast the pointer moves: 1 is a hand\'s pace, 2 takes half as long. (film)',
  'pointer.size': 'the drawn pointer\'s size, where 1 is its size in the window. (render)',
  'typing.ms': 'ms a key, on average: 105 is a quick, sure typist. (film)',
  'clip.width': 'the clip\'s width in pixels, in the window\'s shape. (render)',
  'clip.fps': 'the clip\'s frames a second. (render)',
  'clip.crf': 'H.264 quality: lower is better and larger. (render)',
};

const FILE = 'rostrum.json';
const nested = v => v !== null && typeof v === 'object';
function merged(base, over, from, path = []) {
  const out = { ...base };
  for (const [key, value] of Object.entries(over ?? {})) {
    const name = [...path, key].join('.');
    if (value === undefined) continue;
    if (!(key in base)) throw new Error(`${from}${name} is not a setting: rostrum settings lists them`);
    if (nested(base[key])) { if (!nested(value)) throw new Error(`${from}${name} holds settings, not a value`); out[key] = merged(base[key], value, from, [...path, key]); }
    else if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${from}${name} takes a number`);
    else out[key] = value;
  }
  return out;
}
function project(dir) {
  const file = join(dir, FILE); if (!existsSync(file)) return {};
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${file} is not JSON: ${e.message}`); }
}

// The settings in force: the defaults, then the project's rostrum.json, then what is given. Only the names in
// `defaults` are read from `given`, so film() and render() can pass their options whole.
export function settings(given = {}, { dir = process.cwd() } = {}) {
  const known = Object.fromEntries(Object.keys(defaults).filter(k => k in given).map(k => [k, given[k]]));
  return merged(merged(defaults, project(dir), `${FILE}: `), known, '');
}

const at = (o, name) => name.split('.').reduce((v, k) => v?.[k], o);
export function described({ dir = process.cwd() } = {}) {
  const set = project(dir), now = settings({}, { dir }), wide = Math.max(...Object.keys(about).map(n => n.length));
  const lines = Object.entries(about).map(([name, what]) => {
    const value = at(now, name), own = at(set, name) !== undefined;
    return `  ${name.padEnd(wide)}  ${String(value).padEnd(5)} ${own ? `(${FILE}; ${at(defaults, name)} unless set)  ` : ''}${what}`;
  });
  return `Settings${existsSync(join(dir, FILE)) ? `, with ${FILE} read from ${dir}` : ''}:\n${lines.join('\n')}\n
To change one for a project, put it in ${FILE} where takes are run and rendered: { "camera": { "move": 1200 } }
To change one for a take, pass it to film() or render(): film(page, dir, { camera: { move: 1200 } })
Those marked (film) are fixed when a take is recorded; those marked (render), when it is rendered.`;
}
