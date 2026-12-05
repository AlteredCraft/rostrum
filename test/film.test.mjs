// Films a local page in headless Chrome and renders the take: needs Google Chrome (or CHROME) and ffmpeg.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { open, film, render, sleep } from '../src/index.mjs';

const fixture = new URL('./fixtures/page.html', import.meta.url).href;
const pngSize = file => { const b = readFileSync(file); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('a take records the page at device pixels, the pointer, the presses, the camera, and what to skip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-film-')), take = join(dir, 'take');
  const { browser, page } = await open({ width: 640, height: 400, dpr: 2 });
  try {
    await page.goto(fixture);
    const f = await film(page, take, { quiet: true });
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
