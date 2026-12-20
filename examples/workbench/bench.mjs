// What the workbench takes share: a copy of the Tally example app with Rostrum installed in it, that copy's server
// running, and the workbench page (index.html) opened on it. The page's terminal runs Rostrum for real in the copy's
// directory, so a clip of the workbench shows what the commands print and make.
import { execFile, execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { open } from '../../src/index.mjs';

const repo = fileURLToPath(new URL('../..', import.meta.url)), name = 'tally', project = join(tmpdir(), 'rostrum-workbench', name);
// The port Tally's takes go to.
const app = 'http://localhost:4310';
const kept = /^(node_modules|package-lock\.json)$/;

// What the workbench runs is filmed for real, even while the take of the workbench is only rehearsed.
const { ROSTRUM_REHEARSE, ...outside } = process.env;
// A command typed into the workbench: Rostrum's own, or a take of the project's.
const allowed = words => (words[0] === 'npx' && words[1] === 'rostrum') || (words[0] === 'node' && /^captures\/[\w-]+\.mjs$/.test(words[1] ?? ''));
const run = command => new Promise(done => {
  const words = command.split(/\s+/);
  if (!allowed(words)) return done({ ok: false, out: `${words[0]}: this workbench runs npx rostrum … and node captures/….mjs` });
  execFile(words[0], words.slice(1), { cwd: project, env: outside }, (error, stdout, stderr) => done({ ok: !error, out: (stdout + stderr).trimEnd() }));
});
const inside = file => { const path = resolve(project, file); if (!path.startsWith(project + sep)) throw new Error(`${file} is outside the project`); return path; };
// What the file list shows: the takes, the settings, and what Rostrum made from them, without the app's own source
// or a take's frames.
const listed = /^(captures\/[\w-]+\.mjs|rostrum\.json|[\w-]+\.(mp4|webm|gif|png|jpg)|takes\/[\w-]+\/(stills|failed)\.png)$/;
const walk = (dir = '') => readdirSync(join(project, dir), { withFileTypes: true }).filter(e => e.name !== 'node_modules').sort((a, b) => a.isDirectory() - b.isDirectory() || a.name.localeCompare(b.name))
  .flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);

async function serve() {
  const server = spawn('node', ['--env-file=.env', 'server.mjs'], { cwd: project, env: outside, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  await new Promise((up, failed) => {
    server.stdout.on('data', d => { said += d; if (said.includes('Tally running')) up(); });
    server.stderr.on('data', d => { said += d; });
    server.on('exit', () => failed(new Error(`Tally did not start in ${project}: ${said.trim() || 'no output'}\nIf another Tally is running on ${app}, stop it first.`)));
  });
  // A take that fails ends without close(), and the app is not left running.
  process.on('exit', () => server.kill());
  return server;
}

// Opens the workbench on a fresh copy of Tally.
// - `rendered` names a take the project starts with already filmed and rendered.
// - `also` lists files of the app's own to show in the file list.
// - `change` is given the project's directory before the app starts, to change the copy.
export async function bench({ rendered, also = [], change } = {}) {
  mkdirSync(project, { recursive: true });
  for (const entry of readdirSync(project)) if (!kept.test(entry)) rmSync(join(project, entry), { recursive: true, force: true });
  cpSync(join(repo, 'examples', 'tally'), project, { recursive: true, filter: from => !/\/(node_modules|takes|package-lock\.json|\.env)$/.test(from) });
  writeFileSync(join(project, '.env'), readFileSync(join(project, '.env.example'), 'utf8'));
  // The copy is outside the repository, so its package.json names where Rostrum is.
  const pkg = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8'));
  pkg.devDependencies['@alteredcraft/rostrum'] = `file:${repo}`;
  writeFileSync(join(project, 'package.json'), JSON.stringify(pkg, null, 2));
  if (!existsSync(join(project, 'node_modules', '.bin', 'rostrum'))) execFileSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: project, stdio: 'ignore' });
  change?.(project);
  const server = await serve();
  for (const command of rendered ? [`npx rostrum film captures/${rendered}.mjs`, `npx rostrum render takes/${rendered} ${rendered}.mp4`] : []) {
    const { ok, out } = await run(command); if (!ok) throw new Error(`${command}: ${out}`);
  }

  const { browser, page } = await open({ width: 1280, height: 800, dpr: 3, args: ['--autoplay-policy=no-user-gesture-required'] });
  await page.exposeFunction('benchFiles', () => walk().filter(file => listed.test(file) || also.includes(file))); await page.exposeFunction('benchRun', run);
  await page.exposeFunction('benchRead', file => readFileSync(inside(file), 'utf8')); await page.exposeFunction('benchWrite', (file, text) => writeFileSync(inside(file), text));
  await page.evaluateOnNewDocument((project, root) => { window.bench = { project, root, files: () => benchFiles(), run: c => benchRun(c), read: f => benchRead(f), write: (f, t) => benchWrite(f, t) }; }, name, pathToFileURL(project).href);
  await page.goto(new URL('./index.html', import.meta.url).href); await page.waitForSelector('#files button');

  // Types a command and runs it. A command that takes a while is left out of the clip from soon after it starts.
  // Without a take (`f`), it is run before the clip begins.
  const command = async (f, text, { slow = false } = {}) => {
    const runs = await page.$eval('#term', t => t.dataset.runs), ran = () => page.waitForFunction(n => document.querySelector('#term').dataset.runs !== n, { timeout: 180000 }, runs);
    if (!f) { await page.type('#cmd', text); await page.keyboard.press('Enter'); return ran(); }
    await f.click('#cmd'); await f.type(text); await new Promise(r => setTimeout(r, 350)); await page.keyboard.press('Enter');
    if (slow) { await new Promise(r => setTimeout(r, 900)); f.skip(); await ran(); f.resume(); } else await ran();
  };
  // The rows of the terminal from the last one that holds `from` to the one `rows` after it, `wide` CSS pixels of them:
  // a rectangle for focus(), which does not look inside a scrolled box. Unless `scroll` is false the terminal is scrolled
  // first, as a person would scroll it, to put the row near its top.
  const lines = async (from, { rows = 0, wide, scroll = true } = {}) => {
    const row = `[...document.querySelectorAll('#log div')].findLast(d => d.textContent.includes(${JSON.stringify(from)}))`;
    if (scroll) {
      await page.evaluate(`{ const row = ${row}, term = document.querySelector('#term'); if (row) term.scrollTo({ top: term.scrollTop + row.getBoundingClientRect().top - term.getBoundingClientRect().top - 14, behavior: 'smooth' }); }`);
      await page.evaluate(() => new Promise(settled => { const term = document.querySelector('#term'); let was = -1; const check = () => term.scrollTop === was ? settled() : (was = term.scrollTop, setTimeout(check, 120)); check(); }));
    }
    return page.evaluate((from, rows, wide) => {
      const all = [...document.querySelectorAll('#log div')], first = all.findLastIndex(d => d.textContent.includes(from));
      if (first < 0) throw new Error(`the terminal holds no line with "${from}"`);
      const a = all[first].getBoundingClientRect(), b = all[Math.min(first + rows, all.length - 1)].getBoundingClientRect();
      return { x: a.left, y: a.top, w: Math.min(wide ?? a.width, a.width), h: b.bottom - a.top };
    }, from, rows, wide);
  };
  // Where lines of the open file are in the window, from the one that holds `from` to the one that holds `to`, after
  // scrolling the file to show them: a rectangle for focus().
  const code = (from, to = from) => page.$eval('#body textarea', (t, from, to) => {
    const rows = t.value.split('\n'), first = rows.findIndex(r => r.includes(from)), last = rows.findIndex((r, i) => i >= first && r.includes(to));
    if (first < 0 || last < 0) throw new Error(`the file holds no lines from "${from}" to "${to}"`);
    const style = getComputedStyle(t), height = parseFloat(style.lineHeight), box = t.getBoundingClientRect();
    t.scrollTop = Math.max(0, Math.min((first - 1) * height, t.scrollHeight - t.clientHeight));
    const measure = document.createElement('canvas').getContext('2d'); measure.font = `${style.fontSize} ${style.fontFamily}`;
    const widest = Math.max(...rows.slice(first, last + 1).map(r => measure.measureText(r).width));
    return { x: box.left, y: box.top + parseFloat(style.paddingTop) + first * height - t.scrollTop, w: Math.min(box.width, widest + 2 * parseFloat(style.paddingLeft)), h: (last - first + 1) * height };
  }, from, to);
  // Selects text in the open file, so that typing replaces it: the first there is, or the one in the first `within`.
  // code() brings its line into view.
  const select = (text, within = text) => page.$eval('#body textarea', (t, text, within) => {
    const at = t.value.indexOf(within); if (at < 0 || !within.includes(text)) throw new Error(`the file holds no "${within}"`);
    t.focus(); t.setSelectionRange(at + within.indexOf(text), at + within.indexOf(text) + text.length);
  }, text, within);
  return { browser, page, project, app, command, lines, code, select, file: name => `::-p-aria([name="${name}"][role="button"])`, close: async () => { await browser.close(); server.kill(); } };
}
export const takeDir = name => process.argv[2] || fileURLToPath(new URL(`../../takes/${name}`, import.meta.url));
