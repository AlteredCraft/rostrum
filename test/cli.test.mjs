// Runs the commands a coding agent uses on a take's script: needs Google Chrome (or CHROME) and ffmpeg.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const bin = new URL('../bin/rostrum.mjs', import.meta.url).pathname, index = new URL('../src/index.mjs', import.meta.url).href, fixture = new URL('./fixtures/page.html', import.meta.url).href;
const rostrum = (cwd, ...args) => { const { status, stdout, stderr } = spawnSync(process.execPath, [bin, ...args], { cwd, encoding: 'utf8' }); return { status, out: stdout + stderr }; };
// A project with a take that reads what the project's .env gives and what the command line hands it.
function project(steps) {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-cli-'));
  writeFileSync(join(dir, '.env'), 'TYPED=from the env\n');
  writeFileSync(join(dir, 'take.mjs'), `import { open, film } from ${JSON.stringify(index)};
const { browser, page } = await open({ width: 640, height: 400, dpr: 2 });
await page.goto(${JSON.stringify(fixture)});
const f = await film(page, process.argv[2], { pause: 100, timeout: 300 });
await f.click('#q'); await f.type(process.env.TYPED); await f.press('Enter');
${steps}
await f.stop();
await browser.close();
`);
  return dir;
}

test('rehearse runs a take without filming it, and film writes the stills to check it by', () => {
  const dir = project('');
  try {
    const rehearsed = rostrum(dir, 'rehearse', 'take.mjs', 'takes/one');
    assert.equal(rehearsed.status, 0, rehearsed.out);
    assert.match(rehearsed.out, /#q +textbox "Question"[^]* 3  press Enter\n +new text +"sent from the env"\n\nRehearsed 3 steps/);
    assert.ok(!existsSync(join(dir, 'takes', 'one')) && existsSync(join(dir, 'takes', 'one-rehearsal', '03.png')));

    const filmed = rostrum(dir, 'film', 'take.mjs', 'takes/one');
    assert.equal(filmed.status, 0, filmed.out);
    assert.match(filmed.out, /takes\/one\/stills\.png \d+x\d+, 3 to a row:[^]*press Enter[^]*The clip is \d+\.\d seconds long\. Read takes\/one\/stills\.png to check it, then: npx rostrum render takes\/one <out\.mp4>/);
    assert.ok(existsSync(join(dir, 'takes', 'one', 'stills.png')));

    const poster = rostrum(dir, 'still', 'takes/one', 'poster.png', '--at', 'press Enter', '--width', '640');
    assert.equal(poster.status, 0, poster.out);
    assert.ok(existsSync(join(dir, 'poster.png')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a take that fails gives its status and what the page held, and nothing is made of it', () => {
  const dir = project(`await f.click('#nope');`);
  try {
    for (const command of ['rehearse', 'film']) {
      const { status, out } = rostrum(dir, command, 'take.mjs', 'takes/two');
      assert.equal(status, 1, out);
      assert.match(out, /Step 4, click #nope: nothing matches #nope after 0\.3 s[^]*#q +textbox "Question"/);
      assert.doesNotMatch(out, /^ +at |\[cause\]|Node\.js v/m, 'a failed step is told without a stack trace');
      assert.ok(!existsSync(join(dir, 'takes', 'two', 'stills.png')));
    }
    assert.match(rostrum(dir, 'film', 'missing.mjs').out, /missing\.mjs is not a file/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
