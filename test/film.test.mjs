// Films a local page in headless Chrome and renders the take: needs Google Chrome (or CHROME) and ffmpeg.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import puppeteer from 'puppeteer-core';
import { open, film, render, sleep } from '../src/index.mjs';

const fixture = new URL('./fixtures/page.html', import.meta.url).href;
const pngSize = file => { const b = readFileSync(file); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('a take records the page at device pixels, the pointer, the presses, the camera, and what to skip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-film-')), take = join(dir, 'take');
  const { browser, page } = await open({ width: 640, height: 400, dpr: 2 });
  try {
    await page.goto(fixture);
    const f = await film(page, take, { quiet: true, follow: false, pause: 0 });
    await f.click('#q'); await f.type('hello √x');
    await f.focus('form', 300);
    f.skip(); await sleep(200); f.resume();
    await f.click('button');
    await f.drag({ x: 340, y: 220 }, { x: 500, y: 300 });
    await f.focus(null, 200);
    const done = await f.stop();

    assert.equal(await page.$eval('#out', e => e.textContent), 'sent hello √x');
    assert.equal(await page.$eval('#pad', e => e.dataset.drag), '340,220,500,300');
    assert.equal(await page.evaluate(() => document.documentElement.spellcheck), false);

    const saved = JSON.parse(readFileSync(join(take, 'take.json'), 'utf8'));
    assert.deepEqual([saved.dpr, saved.width, saved.height], [2, 640, 400]);
    assert.ok(saved.frames.length > 5 && saved.frames.every(fr => existsSync(join(take, fr.file))));
    for (const fr of saved.frames) assert.deepEqual(pngSize(join(take, fr.file)), [1280, 800], fr.file);
    assert.ok(saved.frames.every((fr, i) => !i || fr.t >= saved.frames[i - 1].t));
    assert.deepEqual({ x: saved.pointer.at(-1).x, y: saved.pointer.at(-1).y }, { x: 500, y: 300 });
    assert.ok(saved.pointer.length > 50 && saved.pointer.every(pt => pt.t >= saved.start - 50 && pt.t <= saved.end));
    assert.equal(saved.presses.length, 3);
    assert.ok(saved.presses.every(s => s.up > s.down));
    const form = await page.$eval('form', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    assert.deepEqual(saved.camera.map(c => [c.rect, c.ms]), [[form, 300], [null, 200]]);
    assert.deepEqual(saved.marks.map(m => m.label), ['click #q', 'type 8 characters', 'camera on form', 'click button', 'drag 340,220 to 500,300', 'camera on the whole window']);
    assert.equal(saved.skips.length, 1);
    assert.ok(saved.skips[0][1] - saved.skips[0][0] >= 190);
    assert.deepEqual([done.frames, done.overall > 0, done.busiest > 0], [saved.frames.length, true, true]);
    for (const file of ['pointer.png', 'pointer-down.png']) assert.deepEqual(pngSize(join(take, file)), [256, 256]);

    const out = join(dir, 'out.mp4'), clip = render(take, out, { size: '640', fps: 30, quiet: true });
    assert.deepEqual([clip.width, clip.height], [640, 400]);
    const [w, h, frames] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=width,height,nb_read_frames', '-of', 'csv=p=0', out]).toString().trim().split(',').map(Number);
    assert.deepEqual([w, h], [640, 400]);
    const kept = (saved.end - saved.start - (saved.skips[0][1] - saved.skips[0][0])) / 1000;
    assert.ok(Math.abs(frames / 30 - kept) < .1, `${frames} frames for ${kept} s`);
  } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('a page whose frames would not come at device pixels is refused', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-film-'));
  const browser = await puppeteer.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 640, height: 400, deviceScaleFactor: 2 });
    await page.goto(fixture);
    await assert.rejects(film(page, join(dir, 'take'), { quiet: true }), /open\(\)/);
  } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('a take whose page loses its size on the way is refused when it stops', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-film-'));
  const { browser, context, page } = await open({ width: 640, height: 400, dpr: 2 });
  try {
    await page.goto(fixture);
    const f = await film(page, join(dir, 'take'), { quiet: true });
    const other = await context.newPage(); await other.setViewport({ width: 64, height: 64, deviceScaleFactor: 4 }); await other.setContent('<p>another page'); await other.screenshot(); await other.close();
    await f.click('#q'); await f.type('hello');
    await assert.rejects(f.stop(), /frames are 1280x\d+, not 1280x800/);
    assert.throws(() => render(join(dir, 'take'), join(dir, 'out.mp4'), { quiet: true }), /record the take again/);
  } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('the camera follows what is acted on, and actions leave a pause between them', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-film-')), take = join(dir, 'take'), pause = 600;
  const { browser, page } = await open({ width: 640, height: 400, dpr: 2 });
  try {
    await page.goto(fixture);
    const f = await film(page, take, { quiet: true, pause });
    await f.click('#q'); await f.type('hi'); await f.click('button'); await sleep(900); await f.click('#q');
    await f.stop();
    const saved = JSON.parse(readFileSync(join(take, 'take.json'), 'utf8')), follows = saved.camera.filter(c => c.follow);
    assert.deepEqual(follows.map(c => c.on), ['#q', 'the field typed in', 'button', '#q', 'the whole window']);
    const box = selector => page.$eval(selector, e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }), q = await box('#q'), form = await box('form');
    // What is acted on is framed with the form it belongs to.
    assert.deepEqual([follows[0].rect, follows[0].at, follows[1].rect, follows.at(-1).rect], [form, q, form, null]);
    assert.equal(saved.camera.length, follows.length);

    const [first, typed, second, third] = saved.marks;
    assert.deepEqual(saved.marks.map(m => m.label), ['click #q', 'type 2 characters', 'click button', 'click #q', 'the whole window']);
    assert.ok(first.from - saved.start >= pause * 1.5 - 20, 'a longer pause before the first action');
    assert.ok(typed.from - first.t >= pause * .85 - 20 && second.from - typed.t >= pause * .85 - 20, 'a pause between actions');
    assert.ok(third.from - second.t < 900 + 150, 'a sleep in the take counts toward the pause');
    assert.ok(saved.presses[1].down - second.from < 1000, `a short reach to a large target is quick: ${saved.presses[1].down - second.from} ms`);
    assert.ok(follows.at(-1).t - third.t >= pause * 2 - 20, 'the last action is seen for a while before the camera pulls back');
    assert.ok(saved.end - follows.at(-1).t >= 900 + pause * 3 - 50, 'the whole window is held at the end');
  } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('a target outside the window is scrolled to, and a new page is a cut to the whole window', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-film-')), take = join(dir, 'take');
  const { browser, page } = await open({ width: 640, height: 400, dpr: 2 });
  try {
    await page.goto(fixture);
    const f = await film(page, take, { quiet: true, pause: 0 });
    await f.focus('#far', 200);
    assert.ok(await page.evaluate(() => scrollY) > 700, 'the camera is not sent to what is outside the window');
    await f.click('#far');
    assert.equal(await page.$eval('#out', e => e.textContent), 'far');
    assert.ok(f.at.y > 0 && f.at.y < 400, `the pointer stays in the window: ${f.at.y}`);
    f.mark('far clicked');
    await f.click('#again');
    await page.waitForFunction(() => location.search === '?again' && document.readyState === 'complete'); await sleep(300);
    await f.stop();
    const saved = JSON.parse(readFileSync(join(take, 'take.json'), 'utf8'));
    // The camera pulls back before the page scrolls under it, and a new page is shown whole at once.
    assert.deepEqual(saved.camera.map(c => [c.on, c.rect === null, !!c.follow]), [['#far', false, false], ['#far', false, true], ['the whole window', true, true], ['#again', false, true], ['a new page', true, true]]);
    assert.ok(saved.camera[0].rect.y < 400 && saved.camera[0].rect.y > 0, 'the camera is told where the target is once it is in the window');
    assert.equal(saved.camera.at(-1).ms, 0);
    assert.deepEqual(saved.marks.map(m => [m.label, !!m.at]), [['camera on #far', false], ['click #far', false], ['far clicked', true], ['click #again', false], ['a new page', false]]);
    assert.equal(await page.evaluate(() => document.documentElement.spellcheck), false);
  } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('a choice is made in a select with the pointer on it, and the camera is handed back to the actions', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-film-')), take = join(dir, 'take');
  const { browser, page } = await open({ width: 640, height: 400, dpr: 2 });
  try {
    await page.goto(fixture);
    const f = await film(page, take, { quiet: true, pause: 0 });
    await f.select('#size', 'Large');
    assert.deepEqual([await page.$eval('#size', e => e.value), await page.$eval('#out', e => e.textContent)], ['l', 'size l']);
    const b = await page.$eval('#size', e => { const r = e.getBoundingClientRect(); return { right: r.right, bottom: r.bottom, left: r.left, top: r.top }; });
    assert.ok(f.at.x > b.left && f.at.x < b.right && f.at.y > b.top && f.at.y < b.bottom);
    await f.select('#size', 'm');
    assert.equal(await page.$eval('#size', e => e.value), 'm');
    await assert.rejects(f.select('#size', 'Huge'), /no choice “Huge”.*Small, Medium, Large/);
    await f.focus(null, 100); f.follow();
    await f.stop();
    const saved = JSON.parse(readFileSync(join(take, 'take.json'), 'utf8'));
    assert.equal(saved.presses.length, 2);
    assert.ok(saved.presses.every(s => s.up > s.down));
    assert.deepEqual(saved.camera.map(c => [c.on, !!c.release]), [['#size', false], ['#size', false], ['the whole window', false], ['the actions', true]]);
    assert.deepEqual(saved.marks.map(m => m.label), ['select Large in #size', 'select m in #size', 'camera on the whole window']);
  } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('a single-page app that goes to another path is shown whole; a change to the query alone is not', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-film-')), take = join(dir, 'take');
  // A page from a file may not change its path, so this one is served.
  const server = createServer((_, res) => res.setHeader('Content-Type', 'text/html').end(readFileSync(new URL(fixture)))); await new Promise(listening => server.listen(0, '127.0.0.1', listening));
  const { browser, page } = await open({ width: 640, height: 400, dpr: 2 });
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/page.html`);
    const f = await film(page, take, { quiet: true, pause: 0, camera: { pullBack: 320 } });
    await f.click('#route'); await sleep(100);
    assert.equal(await page.evaluate(() => location.search), '?tab=2');
    await f.click('#route'); await sleep(100);
    assert.ok((await page.evaluate(() => location.pathname)).endsWith('/inbox'));
    await f.click('#q');
    await f.stop();
    const saved = JSON.parse(readFileSync(join(take, 'take.json'), 'utf8'));
    assert.deepEqual(saved.camera.map(c => [c.on, c.rect === null, c.ms]).slice(0, 4), [['#route', false, 1000], ['#route', false, 1000], ['a new view', true, 320], ['#q', false, 1000]]);
    assert.deepEqual(saved.marks.map(m => m.label).slice(0, 4), ['click #route', 'click #route', 'a new view', 'click #q']);
  } finally { await browser.close(); server.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('the pointer steps off a tick box it has clicked, so the tick shows, and rests on anything else', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-film-')), take = join(dir, 'take');
  const { browser, page } = await open({ width: 640, height: 400, dpr: 2 });
  try {
    await page.goto(fixture);
    const f = await film(page, take, { quiet: true, pause: 0 }), box = selector => page.$eval(selector, e => { const r = e.getBoundingClientRect(); return { right: r.right, bottom: r.bottom, left: r.left, top: r.top }; });
    for (const selector of ['#item-3', '#loud']) {
      await f.click(selector); const b = await box(selector);
      assert.ok(f.at.x > b.right && f.at.y > b.bottom && f.at.x < b.right + 20, `${selector}: ${f.at.x},${f.at.y}`);
    }
    assert.equal(await page.$eval('#item-3', e => e.checked), true);
    await f.click('button'); const b = await box('button');
    assert.ok(f.at.x > b.left && f.at.x < b.right && f.at.y > b.top && f.at.y < b.bottom);
    await f.stop();
  } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('a directory that holds something other than a take is not emptied', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-film-'));
  const { browser, page } = await open({ width: 640, height: 400, dpr: 2 });
  try {
    await page.goto(fixture);
    mkdirSync(join(dir, 'src')); writeFileSync(join(dir, 'src', 'app.js'), 'kept');
    await assert.rejects(film(page, dir, { quiet: true }), /not a take/);
    assert.equal(readFileSync(join(dir, 'src', 'app.js'), 'utf8'), 'kept');
    // A take, finished or not, and the pictures and clips made from it are replaced.
    const take = join(dir, 'take'); mkdirSync(take); for (const file of ['f000000.png', 'pointer.png', 'stills.png', 'draft.mp4', 'render.ffconcat']) writeFileSync(join(take, file), '');
    const f = await film(page, take, { quiet: true, follow: false, pause: 200 });
    await f.focus('form', 300); await f.stop();
    assert.ok(existsSync(join(take, 'take.json')) && !existsSync(join(take, 'draft.mp4')));
    const saved = JSON.parse(readFileSync(join(take, 'take.json'), 'utf8')), held = saved.end - saved.camera[0].t;
    assert.ok(held >= 300 + 3 * 200 - 30 && held < 2000, `the take ends some time after the camera's last move: ${held} ms`);
  } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});
