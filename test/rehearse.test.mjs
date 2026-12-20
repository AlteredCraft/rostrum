// Rehearses and films a served page in headless Chrome: needs Google Chrome (or CHROME).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { open, film } from '../src/index.mjs';

const fixture = new URL('./fixtures/page.html', import.meta.url).href;
// A page whose button opens a dialog, and whose dialog saves to the server, goes to another path and says so.
const app = `<!doctype html><title>Notes</title><body style="margin:0;font:16px system-ui">
<button id="open" style="position:absolute;left:40px;top:40px">New note</button>
<button id="idle" style="position:absolute;left:200px;top:40px">Idle</button>
<script>
  document.getElementById('open').onclick = () => document.body.insertAdjacentHTML('beforeend', '<div role="dialog" aria-label="A note" id="dlg" style="position:absolute;left:40px;top:100px;padding:20px"><input aria-label="Title"> <button>Save</button></div>');
  document.addEventListener('click', async e => {
    if (e.target.textContent !== 'Save') return;
    await fetch('/api/notes', { method: 'POST' }); document.getElementById('dlg').remove(); history.pushState({}, '', '/notes/7');
    document.body.insertAdjacentHTML('beforeend', '<p role="status" style="position:absolute;left:40px;top:100px;margin:0">Note saved</p>');
  });
</script>`;
async function served() {
  const server = createServer((req, res) => req.method === 'POST' ? setTimeout(() => res.writeHead(201).end('{}'), 150) : res.setHeader('Content-Type', 'text/html').end(app));
  await new Promise(listening => server.listen(0, '127.0.0.1', listening));
  return { server, url: `http://127.0.0.1:${server.address().port}/` };
}

test('a rehearsal records nothing, lists what the page holds, and says what each step caused', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-rehearse-')), take = join(dir, 'take'), said = [], { server, url } = await served();
  const { browser, page } = await open({ width: 640, height: 400, dpr: 2 });
  try {
    await page.goto(url);
    const f = await film(page, take, { rehearse: true, say: line => said.push(line) }), began = Date.now();
    await f.click('#open');
    await f.click('::-p-aria([name="Title"][role="textbox"])'); await f.type('Call the plumber');
    await f.click('::-p-aria([name="Save"][role="button"])');
    await f.wait('[role=status]');
    await f.click('#idle');
    const done = await f.stop(), text = said.join('\n');

    assert.ok(Date.now() - began < 8000, 'a rehearsal does not move at a person\'s pace');
    assert.deepEqual(done, { rehearsed: true, steps: 6 });
    assert.ok(!existsSync(take), 'no take is written');
    assert.deepEqual(readdirSync(`${take}-rehearsal`).sort(), ['01.png', '02.png', '03.png', '04.png', '05.png', '06.png', 'start.png']);
    assert.equal(await page.$eval('[role=status]', e => e.textContent), 'Note saved');

    assert.match(text, /nothing is recorded/);
    assert.match(text, /Notes — http:\/\/127\.0\.0\.1:\d+\/ \(window 640x400\)\n\nTo act on.*\n +#open +button "New note"/);
    assert.match(text, / 1  click #open\n +appeared:\n +To act on.*\n.*textbox "Title".*\n.*button "Save".*\n\n +To frame.*\n +#dlg +dialog "A note".*\n 2  click/);
    assert.match(text, / 3  type 16 characters/);
    assert.match(text, / 4  click .*Save.*\n +asked +POST \/api\/notes → 201, 0\.\d s\n +went to +\/notes\/7 without loading a page: the camera pulls back/);
    assert.match(text, /now on the page:\n +To act on[^]*To frame.*\n +p +status "Note saved"/);
    assert.match(text, / 5  wait for \[role=status\]/);
    assert.match(text, / 6  click #idle.*\n +no change seen/);
    assert.match(text, /Rehearsed 6 steps/);
  } finally { await browser.close(); server.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('a rehearsal is asked for by ROSTRUM_REHEARSE, which also opens the page at one device pixel', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-rehearse-')), said = [];
  process.env.ROSTRUM_REHEARSE = '1';
  const { browser, page } = await open({ width: 640, height: 400, dpr: 3 });
  try {
    assert.equal(page.viewport().deviceScaleFactor, 1);
    await page.goto(fixture);
    const f = await film(page, join(dir, 'take'), { say: line => said.push(line) });
    await f.click('#far'); await f.select('#size', 'Large'); await f.focus('form'); f.skip(); f.resume();
    assert.deepEqual(await f.stop(), { rehearsed: true, steps: 3 });
    assert.equal(await page.$eval('#out', e => e.textContent), 'size l');
    assert.match(said.join('\n'), / 1  click #far.*\n +new text +"far"\n 2  select Large in #size.*\n +new text +"size l"\n 3  camera on form/);
  } finally { delete process.env.ROSTRUM_REHEARSE; await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('a step that fails says which it was, why, and what the page holds, in a take and in a rehearsal', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-rehearse-')), take = join(dir, 'take');
  const { browser, page } = await open({ width: 640, height: 400, dpr: 2 });
  try {
    await page.goto(fixture);
    const f = await film(page, take, { quiet: true, pause: 0, timeout: 300 });
    await f.click('#q');
    await assert.rejects(f.click('#nope'), e => {
      assert.match(e.message, /^Step 2, click #nope: nothing matches #nope after 0\.3 s\nThe page is file:.*page\.html, pictured in .*failed\.png\. On it now:\nTo act on.*\n[^]*\n +#q +textbox "Question"/);
      return true;
    });
    assert.ok(existsSync(join(take, 'failed.png')));
    await assert.rejects(f.click('#unseen'), /Step 3, click #unseen: #unseen matches 1 element, but none that is visible after 0\.3 s/);
    await assert.rejects(f.focus('#nope'), /Step 4, camera on #nope: nothing matches #nope/);
    await assert.rejects(f.select('#size', 'Huge'), /Step 5, select Huge in #size: #size has no choice “Huge”/);
    await assert.rejects(f.wait('#never', { timeout: 200 }), /Step 6, wait for #never: nothing matches #never after 0\.2 s/);
    await f.stop();

    const said = [], r = await film(page, take, { rehearse: true, timeout: 300, say: line => said.push(line) });
    await assert.rejects(r.click('#nope'), /Step 1, click #nope: nothing matches #nope after 0\.3 s\nThe page is .*pictured in .*take-rehearsal.failed\.png/);
    assert.ok(existsSync(join(`${take}-rehearsal`, 'failed.png')) && existsSync(join(take, 'take.json')), 'a rehearsal leaves the take that is there alone');
  } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('a rehearsal says when a selector finds more than one element', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-rehearse-')), said = [];
  const { browser, page } = await open({ width: 640, height: 400, dpr: 1 });
  try {
    await page.goto(fixture);
    const f = await film(page, join(dir, 'take'), { rehearse: true, say: line => said.push(line) });
    await f.click('li'); await f.stop();
    assert.match(said.join('\n'), /li matches 2 elements: the first is used/);
  } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('a key is pressed, alone or with others held, and a wait is marked', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-rehearse-')), take = join(dir, 'take');
  const { browser, page } = await open({ width: 640, height: 400, dpr: 2 });
  try {
    await page.goto(fixture);
    const f = await film(page, take, { quiet: true, pause: 300 });
    await f.click('#q'); await f.type('hi'); await f.press('Enter');
    assert.equal(await page.$eval('#out', e => e.textContent), 'sent hi');
    await f.click('#q'); await f.type('x', { replace: true });
    assert.equal(await page.$eval('#q', e => e.value), 'x');
    await f.press('Control+k');
    assert.equal(await page.$eval('#out', e => e.textContent), 'palette');
    await page.evaluate(() => { setTimeout(() => document.body.insertAdjacentHTML('beforeend', '<p id="late" style="position:absolute;left:300px;top:20px;margin:0">Late</p>'), 400); });
    await f.wait('#late');
    await page.evaluate(() => { setTimeout(() => document.getElementById('late').remove(), 200); });
    await f.wait('#late', { gone: true });
    await f.stop();
    const saved = JSON.parse(readFileSync(join(take, 'take.json'), 'utf8')), labels = saved.marks.map(m => m.label);
    assert.deepEqual(labels.slice(0, 8), ['click #q', 'type 2 characters', 'press Enter', 'click #q', 'type 1 character', 'press Control+k', 'wait for #late', 'wait for #late to go']);
    const [, , , , , pressed, waited] = saved.marks;
    assert.ok(waited.t - waited.from >= 300, 'the mark is when what was waited for showed');
    assert.ok(pressed.from - saved.marks[4].t >= 300 * .85 - 20, 'a key press waits its turn like any action');
  } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('a page is opened in the light colour scheme unless the dark one is asked for', async () => {
  for (const [scheme, dark] of [[undefined, false], ['dark', true]]) {
    const { browser, page } = await open({ width: 320, height: 200, dpr: 1, scheme });
    try {
      await page.goto(fixture);
      assert.equal(await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches), dark);
    } finally { await browser.close(); }
  }
});
