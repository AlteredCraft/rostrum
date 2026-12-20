import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { doctor, reported } from '../src/doctor.mjs';

const root = new URL('..', import.meta.url).pathname;
const encoders = (...names) => ` V....D libx264rgb\n${names.map(n => ` V....D ${n}  the ${n} encoder`).join('\n')}\n`;
// An ffmpeg that answers as given, and no git, so the takes/ check is left out.
const ffmpeg = ({ version = '8.1.2', has = ['libx264', 'libvpx-vp9'] } = {}) => (cmd, args) => {
  if (cmd !== 'ffmpeg') throw Object.assign(new Error(`spawnSync ${cmd} ENOENT`), { code: 'ENOENT' });
  return args[0] === '-version' ? `ffmpeg version ${version} Copyright (c) 2000-2026 the FFmpeg developers\n` : encoders(...has);
};
const missing = cmd => { throw Object.assign(new Error(`spawnSync ${cmd} ENOENT`), { code: 'ENOENT' }); };
const chrome = async () => ({ browser: { version: async () => 'Chrome/143.0.7499.40', close: async () => {} } });
const fakes = { run: ffmpeg(), launch: chrome };
const check = (result, name) => result.checks.find(c => c.name === name);
function inTemp(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-doctor-'));
  return Promise.resolve(fn(dir)).finally(() => rmSync(dir, { recursive: true, force: true }));
}

test('here, every required check passes', async () => {
  const result = await doctor({ dir: root });
  for (const c of result.checks) if (c.required) assert.ok(c.ok, `${c.name}: ${c.found} ${c.fix ?? ''}`);
  assert.equal(result.ok, true);
  assert.deepEqual(result.checks.map(c => c.name).slice(0, 4), ['Node', 'Chrome', 'ffmpeg', 'Settings']);
  assert.match(check(result, 'Node').found, /^Node \d+\.\d+\.\d+$/);
  assert.match(check(result, 'Chrome').found, /Chrome \d+\./);
  assert.match(check(result, 'ffmpeg').found, /^ffmpeg \d+\.\d+.* with libx264/);
  assert.ok(check(result, 'takes/').ok);
  assert.equal(check(result, 'App'), undefined);
});

test('a Node older than the package needs fails', () => inTemp(async dir => {
  const result = await doctor({ dir }, { ...fakes, node: '20.11.1' });
  const c = check(result, 'Node');
  assert.deepEqual([result.ok, c.ok, c.required], [false, false, true]);
  assert.match(c.fix, /22\.12\.0/);
}));

test('a missing ffmpeg, or one without libx264, fails with what to do', () => inTemp(async dir => {
  const none = await doctor({ dir }, { ...fakes, run: missing });
  assert.equal(none.ok, false);
  assert.match(check(none, 'ffmpeg').found, /not found/);
  assert.match(check(none, 'ffmpeg').fix, /install ffmpeg/i);

  const bare = await doctor({ dir }, { ...fakes, run: ffmpeg({ has: ['libvpx-vp9'] }) });
  assert.equal(bare.ok, false);
  assert.deepEqual([check(bare, 'ffmpeg').ok, check(bare, 'ffmpeg').required], [false, true]);
  assert.match(check(bare, 'ffmpeg').fix, /libx264/);
}));

test('an ffmpeg older than 7, or without libvpx-vp9, is a warning', () => inTemp(async dir => {
  const old = await doctor({ dir }, { ...fakes, run: ffmpeg({ version: '6.1.1', has: ['libx264'] }) });
  const c = check(old, 'ffmpeg');
  assert.equal(old.ok, true);
  assert.deepEqual([c.ok, c.required], [false, false]);
  assert.match(c.found, /ffmpeg 6\.1\.1 with libx264/);
  assert.match(c.fix, /7 or later/);
  assert.match(c.fix, /\.webm/);
  assert.equal(check(await doctor({ dir }, fakes), 'ffmpeg').ok, true);
}));

test('a Chrome that does not launch fails, and only Linux is told about --no-sandbox', () => inTemp(async dir => {
  const launch = async () => { throw new Error('Could not find Chrome (ver. 143.0.7499.40).\nMore detail'); };
  const mac = await doctor({ dir }, { ...fakes, launch, platform: 'darwin' });
  const c = check(mac, 'Chrome');
  assert.deepEqual([mac.ok, c.ok, c.required], [false, false, true]);
  assert.match(c.found, /Could not find Chrome/);
  assert.doesNotMatch(c.found, /More detail/);
  assert.match(c.fix, /Google Chrome/);
  assert.match(c.fix, /CHROME/);
  assert.doesNotMatch(c.fix, /no-sandbox/);
  assert.match(check(await doctor({ dir }, { ...fakes, launch, platform: 'linux' }), 'Chrome').fix, /--no-sandbox/);
}));

test('the project\'s settings: the defaults without rostrum.json, and a bad one fails by name', () => inTemp(async dir => {
  const none = check(await doctor({ dir }, fakes), 'Settings');
  assert.ok(none.ok);
  assert.match(none.found, /defaults/);
  writeFileSync(join(dir, 'rostrum.json'), '{ "pace": 1 }');
  const result = await doctor({ dir }, fakes), bad = check(result, 'Settings');
  assert.deepEqual([result.ok, bad.ok, bad.required], [false, false, true]);
  assert.match(bad.found, /pace/);
  assert.match(bad.fix, /rostrum\.json/);
}));

test('takes/ is checked only in a git work tree, and not ignored is a warning', () => inTemp(async dir => {
  const real = { launch: chrome };
  assert.equal(check(await doctor({ dir }, real), 'takes/'), undefined);
  execFileSync('git', ['init', '-q'], { cwd: dir });
  const shown = await doctor({ dir }, real), c = check(shown, 'takes/');
  assert.deepEqual([shown.ok, c.ok, c.required], [true, false, false]);
  assert.match(c.fix, /\.gitignore/);
  writeFileSync(join(dir, '.gitignore'), 'takes/\n');
  assert.ok(check(await doctor({ dir }, real), 'takes/').ok);
}));

test('the agent skill: missing or from another version is a warning, the same is a pass', () => inTemp(async dir => {
  const missingSkill = check(await doctor({ dir }, fakes), 'Skill');
  assert.deepEqual([missingSkill.ok, missingSkill.required], [false, false]);
  assert.match(missingSkill.fix, /npx rostrum skill/);
  const to = join(dir, '.claude', 'skills', 'rostrum');
  mkdirSync(to, { recursive: true });
  writeFileSync(join(to, 'SKILL.md'), 'an older skill');
  const other = check(await doctor({ dir }, fakes), 'Skill');
  assert.equal(other.ok, false);
  assert.match(other.found, /another version/);
  assert.match(other.fix, /npx rostrum skill/);
  writeFileSync(join(to, 'SKILL.md'), readFileSync(join(root, 'skills', 'rostrum', 'SKILL.md')));
  assert.ok(check(await doctor({ dir }, fakes), 'Skill').ok);
}));

test('the app passes on any HTTP answer, and fails when nothing answers', () => inTemp(async dir => {
  const server = createServer((req, res) => { res.writeHead(404); res.end('no'); });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${server.address().port}/`;
  try {
    const up = await doctor({ url, dir }, fakes), app = check(up, 'App');
    assert.deepEqual([up.ok, app.ok, app.required], [true, true, true]);
    assert.match(app.found, /404/);
  } finally { await new Promise(done => server.close(done)); }

  const down = await doctor({ url, dir }, fakes), app = check(down, 'App');
  assert.deepEqual([down.ok, app.ok], [false, false]);
  assert.match(app.found, /refused/);
  assert.match(app.fix, /start/i);

  const slow = async () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); };
  assert.match(check(await doctor({ url, dir }, { ...fakes, fetch: slow }), 'App').found, /no answer within/);
}));

test('the report marks each check, gives the fix under a failure, and says whether Rostrum is ready', () => {
  const checks = [
    { name: 'Node', ok: true, required: true, found: 'Node 26.8.2' },
    { name: 'ffmpeg', ok: false, required: true, found: 'not found on the PATH', fix: 'Install ffmpeg.' },
    { name: 'Skill', ok: false, required: false, found: 'not installed', fix: 'Run `npx rostrum skill`.' },
  ];
  const text = reported({ ok: false, checks }), lines = text.split('\n');
  assert.match(lines[0], /^\s*ok\b.*Node.*Node 26\.8\.2/);
  assert.match(text, /FAIL.*ffmpeg.*not found on the PATH\n\s+Install ffmpeg\./);
  assert.match(text, /warn.*Skill.*not installed\n\s+Run `npx rostrum skill`\./);
  assert.match(lines.at(-1), /not ready/);
  assert.match(reported({ ok: true, checks: [checks[0], checks[2]] }).split('\n').at(-1), /ready to film and render/);
  assert.doesNotMatch(reported({ ok: true, checks: [checks[0]] }), /not ready/);
});
