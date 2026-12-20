// Checks that what Rostrum needs is here before a take is written: Node, Chrome, ffmpeg, the project's settings, that
// takes are kept out of version control, the agent skill, and the app answering at its URL.
// - doctor() gives each check as { name, ok, required, found, fix }, and ok when every required one passed. A check that
//   is not required and fails is a warning: Rostrum works, with less.
// - reported() gives the text `rostrum doctor` prints.
// The second argument replaces how a check looks, so the tests can show a missing ffmpeg without uninstalling it.
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { open } from './open.mjs';
import { settings } from './settings.mjs';

const own = path => new URL(`../${path}`, import.meta.url);
const real = {
  run: (cmd, args, { cwd } = {}) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
  launch: () => open({ dpr: 1 }),
  fetch: globalThis.fetch,
  node: process.versions.node,
  platform: process.platform,
};
const WAIT = 5000;
const firstLine = e => String(e?.message ?? e).split('\n')[0].trim();
const passed = (name, found, required = true) => ({ name, ok: true, required, found });
const failed = (name, found, fix, required = true) => ({ name, ok: false, required, found, fix });

const parts = v => v.split('.').map(Number);
const atLeast = (v, least) => { const a = parts(v), b = parts(least); for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return true; };
function node({ node: version }) {
  const range = JSON.parse(readFileSync(own('package.json'), 'utf8')).engines.node, least = range.replace(/^>=\s*/, '');
  return atLeast(version, least) ? passed('Node', `Node ${version}`) : failed('Node', `Node ${version}`, `Install Node ${least} or later (the package needs ${range}).`);
}

async function chrome({ launch, platform }) {
  try {
    const { browser } = await launch();
    try { return passed('Chrome', (await browser.version()).replace(/^(Headless)?Chrome\//, 'Chrome ') + (process.env.CHROME ? ` (CHROME=${process.env.CHROME})` : '')); }
    finally { await browser.close(); }
  } catch (e) {
    return failed('Chrome', `Chrome did not launch: ${firstLine(e)}`, 'Install Google Chrome, or set CHROME to the path of a Chromium executable'
      + (platform === 'linux' ? `; in a Linux container Chrome may also need open({ args: ['--no-sandbox'] }) in each take.` : '.'));
  }
}

// A long take's filter graph is read from a file, which needs ffmpeg 7 or later.
function ffmpeg({ run }) {
  let version, list;
  try { version = /^ffmpeg version (\S+)/m.exec(run('ffmpeg', ['-version']))?.[1] ?? 'of an unknown version'; list = run('ffmpeg', ['-hide_banner', '-encoders']); }
  catch (e) {
    return e.code === 'ENOENT' ? failed('ffmpeg', 'ffmpeg was not found on the PATH', 'Install ffmpeg (on macOS, `brew install ffmpeg`; on Debian or Ubuntu, `apt-get install ffmpeg`) so that it is on the PATH.')
      : failed('ffmpeg', `ffmpeg did not run: ${firstLine(e)}`, 'Reinstall ffmpeg so that `ffmpeg -version` runs.');
  }
  const has = name => new RegExp(`^\\s*\\S+\\s+${name}\\s`, 'm').test(list), major = +(/^n?(\d+)\./.exec(version)?.[1] ?? Infinity);
  const encoders = ['libx264', 'libvpx-vp9'].filter(has), found = `ffmpeg ${version}${encoders.length ? ` with ${encoders.join(' and ')}` : ''}`;
  if (!has('libx264')) return failed('ffmpeg', `${found}, without libx264`, 'Install an ffmpeg built with libx264 (the H.264 encoder every clip is written with), such as Homebrew\'s or a static build from ffmpeg.org.');
  const short = [major < 7 && 'install ffmpeg 7 or later, which a long take needs to render', !has('libvpx-vp9') && 'install an ffmpeg built with libvpx-vp9, without which .webm clips cannot be written'].filter(Boolean);
  if (!short.length) return passed('ffmpeg', found);
  const fix = short.join('; and '), say = fix[0].toUpperCase() + fix.slice(1) + '.';
  return failed('ffmpeg', found, say, false);
}

function project({ dir }) {
  try { settings({}, { dir }); }
  catch (e) { return failed('Settings', e.message, `Correct or remove ${join(dir, 'rostrum.json')}: \`npx rostrum settings\` lists the settings it can hold.`); }
  return passed('Settings', existsSync(join(dir, 'rostrum.json')) ? 'rostrum.json read' : 'no rostrum.json, so the defaults are in force');
}

// A take's frames are lossless PNGs, often hundreds of megabytes, so they do not belong in a repository.
function ignored({ run, dir }) {
  const git = args => { try { return run('git', args, { cwd: dir }); } catch { return undefined; } };
  if (git(['rev-parse', '--is-inside-work-tree'])?.trim() !== 'true') return undefined;
  return git(['check-ignore', '-q', 'takes/']) !== undefined ? passed('takes/', 'takes/ is ignored by git', false)
    : failed('takes/', 'takes/ is not ignored by git', 'Add `takes/` to .gitignore: a take\'s frames are large lossless PNGs.', false);
}

function skill({ dir }) {
  const theirs = join(dir, '.claude', 'skills', 'rostrum', 'SKILL.md');
  if (!existsSync(theirs)) return failed('Skill', 'the agent skill is not installed in this project', 'Run `npx rostrum skill` in the project\'s directory to install it at .claude/skills/rostrum/SKILL.md.', false);
  return readFileSync(theirs, 'utf8') === readFileSync(own('skills/rostrum/SKILL.md'), 'utf8') ? passed('Skill', 'the agent skill is this version\'s', false)
    : failed('Skill', 'the project\'s agent skill is from another version of Rostrum', 'Run `npx rostrum skill` in the project\'s directory to write this version\'s.', false);
}

async function app({ fetch, url }) {
  if (!URL.canParse(url)) return failed('App', `${url} is not a URL`, 'Give the app\'s whole address, such as http://localhost:3000.');
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(WAIT) });
    await answer.body?.cancel();
    return passed('App', `${url} answered with HTTP ${answer.status}`);
  } catch (e) {
    const why = e.name === 'TimeoutError' ? `no answer within ${WAIT / 1000} seconds`
      : e.cause?.code === 'ECONNREFUSED' ? 'the connection was refused' : firstLine(e.cause ?? e);
    return failed('App', `nothing answered at ${url}: ${why}`, `Start the app so that it answers at ${url}, then check again: Rostrum does not start it.`);
  }
}

export async function doctor({ url, dir = process.cwd() } = {}, replaced = {}) {
  const how = { ...real, ...replaced, dir, url };
  const checks = [node(how), await chrome(how), ffmpeg(how), project(how), ignored(how), skill(how), url !== undefined && await app(how)].filter(Boolean);
  return { ok: checks.every(c => c.ok || !c.required), checks };
}

export function reported({ ok, checks }) {
  const wide = Math.max(...checks.map(c => c.name.length)), indent = ' '.repeat(6 + wide + 2);
  const lines = checks.map(c => `${(c.ok ? 'ok' : c.required ? 'FAIL' : 'warn').padEnd(6)}${c.name.padEnd(wide)}  ${c.found}${c.ok ? '' : `\n${indent}${c.fix}`}`);
  const warnings = checks.filter(c => !c.ok && !c.required).length;
  const last = !ok ? 'Rostrum is not ready: do what is under each FAIL, then run `npx rostrum doctor` again.'
    : `Rostrum is ready to film and render${warnings ? `, with ${warnings} warning${warnings > 1 ? 's' : ''} above` : ''}.`;
  return `${lines.join('\n')}\n\n${last}`;
}
