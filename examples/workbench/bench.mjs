// What the workbench takes share: a small project that uses Rostrum, its page served as a running app, and the
// workbench page (index.html) opened on it. The page's terminal runs Rostrum for real in the project's directory, so a
// clip of the workbench shows what the commands print and make.
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync, existsSync, copyFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { open } from '../../src/index.mjs';

const repo = fileURLToPath(new URL('../..', import.meta.url)), name = 'join-demo', project = join(tmpdir(), 'rostrum-workbench', name), PORT = 4173;
const app = `http://localhost:${PORT}/join`;
const take = `// Film: "join the list, and show the thanks"
import { open, film } from '@alteredcraft/rostrum';

const { browser, page } = await open({ width: 1280, height: 800, dpr: 3 });
await page.goto('${app}');

const f = await film(page, 'takes/join');
await f.click('#email');
await f.type('ada@example.test');
await f.click('::-p-aria([name="Join"][role="button"])');
await f.stop();
await browser.close();
`;

// A command typed into the workbench: Rostrum's own, or a take of the project's.
const allowed = words => (words[0] === 'npx' && words[1] === 'rostrum') || (words[0] === 'node' && /^captures\/[\w-]+\.mjs$/.test(words[1] ?? ''));
const run = command => new Promise(done => {
  const words = command.split(/\s+/);
  if (!allowed(words)) return done({ ok: false, out: `${words[0]}: this workbench runs npx rostrum … and node captures/….mjs` });
  execFile(words[0], words.slice(1), { cwd: project }, (error, stdout, stderr) => done({ ok: !error, out: (stdout + stderr).trimEnd() }));
});
const inside = file => { const path = resolve(project, file); if (!path.startsWith(project + sep)) throw new Error(`${file} is outside the project`); return path; };
// What the file list shows: the project's own files and what Rostrum made from them, without a take's frames.
const hidden = /^(node_modules|package(-lock)?\.json|f\d+\.png|pointer(-down)?\.png|take\.json|render\..+|\.DS_Store)$/;
const files = (dir = '') => readdirSync(join(project, dir), { withFileTypes: true }).filter(e => !hidden.test(e.name)).sort((a, b) => a.isDirectory() - b.isDirectory() || a.name.localeCompare(b.name))
  .flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]);

// Opens the workbench on a fresh project. `filmed` and `rendered` say how far along the project starts, and `json` is
// what its rostrum.json holds, if anything.
export async function bench({ filmed = false, rendered = false, json } = {}) {
  mkdirSync(project, { recursive: true });
  for (const entry of readdirSync(project)) if (!/^(node_modules|package(-lock)?\.json)$/.test(entry)) rmSync(join(project, entry), { recursive: true, force: true });
  if (!existsSync(join(project, 'node_modules', '.bin', 'rostrum'))) {
    writeFileSync(join(project, 'package.json'), JSON.stringify({ name, private: true, type: 'module' }));
    execFileSync('npm', ['install', '--no-audit', '--no-fund', '--save-dev', repo], { cwd: project, stdio: 'ignore' });
  }
  mkdirSync(join(project, 'captures')); writeFileSync(join(project, 'captures', 'join.mjs'), take);
  mkdirSync(join(project, 'site')); copyFileSync(join(repo, 'examples', 'form.html'), join(project, 'site', 'join.html'));
  if (json !== undefined) writeFileSync(join(project, 'rostrum.json'), json);
  const server = createServer((_, res) => res.setHeader('Content-Type', 'text/html').end(readFileSync(join(project, 'site', 'join.html')))); await new Promise(listening => server.listen(PORT, listening));
  // Run without blocking: the take being filmed loads the page this process serves.
  for (const [wanted, command] of [[filmed || rendered, 'node captures/join.mjs'], [rendered, 'npx rostrum render takes/join join.mp4']]) {
    if (!wanted) continue; const { ok, out } = await run(command); if (!ok) throw new Error(`${command}: ${out}`);
  }

  const { browser, page } = await open({ width: 1280, height: 800, dpr: 3, args: ['--autoplay-policy=no-user-gesture-required'] });
  await page.exposeFunction('benchFiles', files); await page.exposeFunction('benchRun', run);
  await page.exposeFunction('benchRead', file => readFileSync(inside(file), 'utf8')); await page.exposeFunction('benchWrite', (file, text) => writeFileSync(inside(file), text));
  await page.evaluateOnNewDocument((project, root) => { window.bench = { project, root, files: () => benchFiles(), run: c => benchRun(c), read: f => benchRead(f), write: (f, t) => benchWrite(f, t) }; }, name, pathToFileURL(project).href);
  await page.goto(new URL('./index.html', import.meta.url).href); await page.waitForSelector('#files button');
  // Types a command and runs it. A command that takes a while is left out of the clip from soon after it starts.
  const command = async (f, text, { slow = false } = {}) => {
    const runs = await page.$eval('#term', t => t.dataset.runs), ran = () => page.waitForFunction(n => document.querySelector('#term').dataset.runs !== n, { timeout: 120000 }, runs);
    await f.click('#cmd'); await f.type(text); await new Promise(r => setTimeout(r, 350)); await page.keyboard.press('Enter');
    if (slow) { await new Promise(r => setTimeout(r, 900)); f.skip(); await ran(); f.resume(); } else await ran();
  };
  return { browser, page, project, app, command, file: name => `::-p-aria([name="${name}"][role="button"])`, close: async () => { await browser.close(); server.close(); } };
}
export const takeDir = name => process.argv[2] || fileURLToPath(new URL(`../../takes/${name}`, import.meta.url));
