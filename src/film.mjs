// Records a take for render.mjs, which draws the pointer and moves the camera afterwards:
// - the page's frames, lossless and without a pointer, at the page's device pixels, so a close-up stays sharp;
// - where the pointer was and when it pressed, moved and typed at a person's pace (human.mjs);
// - what the camera should frame from when: what is acted on (follow) and what the take asks for (focus);
// - the stretches to leave out (skip, resume), and a mark at the end of each action, for the sheet of stills.
// const f = await film(page, dir); … await f.stop();
import { writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { seeded, reach, keystrokes } from './human.mjs';
import { rates, describe } from './rate.mjs';
import { pngSize, sized } from './png.mjs';
import { settings } from './settings.mjs';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

// The pointer render.mjs draws, up and pressed: 64 CSS px square with the arrow's tip at its centre.
const arrow = (scale, ring) => `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${ring ? '<circle cx="32" cy="32" r="15" fill="rgb(59 91 219 / 22%)" stroke="rgb(59 91 219 / 80%)" stroke-width="1.5"/>' : ''}
  <g transform="translate(32 32) scale(${scale}) translate(-4 -2)" style="filter:drop-shadow(0 1px 1.5px rgb(0 0 0 / 40%))"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.4-3.6-6.9L4 20z" fill="#111" stroke="#fff" stroke-width="3" paint-order="stroke" stroke-linejoin="round"/></g></svg>`;

// film() empties its directory, so it refuses one holding anything a take and its renders don't leave behind.
const leftBy = /^(take\.json|render\.(ffconcat|graph)|\.DS_Store|.+\.(png|mp4))$/;
function emptied(dir) {
  const held = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : [];
  const other = held.find(e => !e.isFile() || !leftBy.test(e.name)) ?? (held.some(e => /^(take\.json|pointer\.png)$/.test(e.name)) ? null : held[0]);
  if (other) throw new Error(`${dir} holds ${other.name}, which is not a take's: film() empties its directory first, so give it one of its own`);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
}

// - `follow`: the camera closes in on whatever is acted on and what it belongs to, stays while the next action is in
//   view, pulls back before the page scrolls, cuts to the whole window when the page loads a new one, and pulls back
//   before the take stops. A single-page app that goes to another path is pulled back from too. focus() still frames
//   what it is told to, and follow() hands the camera back.
// - `pause`: at least this many ms pass between one action and the next, half as much again before the first, and
//   three times as much after the last. Waiting the take does itself counts toward it. 0 for none.
// - `hide` lists selectors kept out of the recording on this page and the ones the take goes on to: Next.js's dev badge
//   unless told otherwise.
// - `seed` fixes how the pointer bows and the typing varies; `x` and `y` are where the pointer starts.
// - `camera`, `pointer` and `typing` set the pace and the framing (settings.mjs), as rostrum.json does for a project.
export async function film(page, dir, options = {}) {
  const { follow = true, seed = 1, x, y, hide = ['nextjs-portal'], quiet = false } = options, { pause, camera: cam, pointer: hand, typing } = settings(options);
  const viewport = page.viewport();
  if (!viewport) throw new Error('The page has no viewport set: open it with open()');
  const { width, height, deviceScaleFactor: dpr = 1 } = viewport, rand = seeded(seed);
  emptied(dir);
  // The pointers are drawn in a browser context of their own: a second page in the take's context leaves the take's
  // page at the window's size, not its viewport's, until it next navigates.
  const apart = await page.browser().createBrowserContext(), art = await apart.newPage(); await art.setViewport({ width: 64, height: 64, deviceScaleFactor: 4 });
  for (const [file, svg] of [['pointer.png', arrow(1.15, false)], ['pointer-down.png', arrow(1, true)]]) {
    await art.setContent(`<html style="background:transparent"><body style="margin:0;background:transparent">${svg}`); await art.screenshot({ path: join(dir, file), omitBackground: true });
  }
  await apart.close(); await page.bringToFront();
  // The spelling checker's underlines stay off too.
  const tidy = hide => {
    const run = () => { document.documentElement.spellcheck = false; if (!hide.length) return; const s = document.createElement('style'); s.textContent = `${hide.join(',')}{display:none!important}`; (document.head || document.documentElement).append(s); };
    if (document.readyState === 'loading') addEventListener('DOMContentLoaded', run); else run();
  };
  await page.evaluateOnNewDocument(tidy, hide); await page.evaluate(tidy, hide);

  const cdp = await page.createCDPSession(), frames = [], pointer = [], presses = [], camera = [], skips = [], marks = [], writes = [], wrong = []; let n = 0, first;
  const firstFrame = new Promise(resolve => { first = resolve; });
  // What the camera was last sent to is close (not the whole window), when its move ends, when the last action ended,
  // and whether one has begun.
  let close = false, settled = 0, rested = Date.now(), begun = false;
  // The page shows the old page until the new one paints, so the camera cuts to the whole window at the new page's
  // first frame, not when the page changed. `arrived` is when a page changed that has yet to show.
  let arrived = null;
  const arrive = t => { if (arrived === null) return; arrived = null; if (follow) camera.push({ t, rect: null, ms: 0, follow: true, on: 'a new page' }); marks.push({ from: t, t, label: 'a new page', page: true }); };
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const png = Buffer.from(data, 'base64'), file = `f${String(n++).padStart(6, '0')}.png`, t = Math.round(metadata.timestamp * 1000); frames.push({ t, file });
    if (arrived !== null && t >= arrived) arrive(t);
    if (!sized(png, width * dpr, height * dpr)) wrong.push(pngSize(png).join('x'));
    writes.push(writeFile(join(dir, file), png)); cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}); first(png);
  });
  const at = { x: x ?? width / 2, y: y ?? height / 2 }, put = async (px, py) => { await page.mouse.move(px, py); at.x = px; at.y = py; pointer.push({ t: Date.now(), x: px, y: py }); };
  await put(at.x, at.y);
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  const start = Date.now();
  // Chrome sends the first frame at once. A page launched without the forced scale factor gives frames at fewer pixels
  // than its viewport says, which would only show as a soft close-up after the take.
  let waiting; await Promise.race([firstFrame, new Promise(resolve => { waiting = setTimeout(resolve, 3000); })]); clearTimeout(waiting);
  if (wrong.length) {
    await cdp.send('Page.stopScreencast');
    throw new Error(`The page's frames are ${wrong[0]}, not ${width * dpr}x${height * dpr}: open the page with open(), which launches Chrome at the page's device scale factor`);
  }

  rested = start;
  // `at` is what is acted on, where `rect` is what it belongs to: render.mjs leaves the camera where it is while `at` is in view.
  const look = (rect, on, { ms = cam.move, at } = {}) => { if (!follow) return; arrive(arrived); const t = Date.now(); camera.push({ t, rect, ms, follow: true, on, ...(at && { at }) }); close = rect !== null; settled = t + ms; };
  await cdp.send('Page.enable');
  // Where the page is: a single-page app goes to another path without loading a page, and what the camera was close
  // on is usually gone, so it pulls back. A change to the query or the fragment alone is taken as the same view.
  const { frameTree } = await cdp.send('Page.getFrameTree'), main = frameTree.frame.id, pathOf = url => { try { return new URL(url).pathname; } catch { return url; } };
  let path = pathOf(frameTree.frame.url);
  cdp.on('Page.frameNavigated', ({ frame }) => { if (frame.parentId) return; path = pathOf(frame.url); arrive(arrived); arrived = Date.now(); close = false; });
  cdp.on('Page.navigatedWithinDocument', ({ frameId, url }) => {
    if (frameId !== main || pathOf(url) === path) return; path = pathOf(url);
    if (!follow) return; const t = Date.now(); look(null, 'a new view', { ms: cam.pullBack }); marks.push({ from: t, t: t + cam.pullBack, label: 'a new view' });
  });
  const gap = async () => {
    const wait = rested + (begun ? pause * (.85 + .3 * rand()) : pause * 1.5) - Date.now(); begun = true;
    if (pause && wait > 0) await sleep(wait);
    return Date.now();
  };
  const done = (from, label) => { rested = Date.now(); marks.push({ from, t: rested, label }); };

  const named = target => { const { x, y, w, h } = Object(target), r = Math.round; return typeof target === 'string' ? target : w !== undefined ? `${r(x)},${r(y)} ${r(w)}x${r(h)}` : x !== undefined ? `${r(x)},${r(y)}` : 'an element'; };
  const handle = async target => typeof target === 'string' ? await page.waitForSelector(target, { visible: true }) : target;
  // Brings an element into the window, smoothly, and waits for it to stop. A close camera pulls back first: the page
  // would otherwise scroll under a close view of somewhere else.
  const reveal = async el => {
    const outside = await el.evaluate(e => { const r = e.getBoundingClientRect(), fits = r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, fills = r.top <= 0 && r.bottom >= innerHeight; return !fits && !fills; });
    if (!outside) return;
    if (follow && close) { look(null, 'the whole window', { ms: cam.pullBack }); await sleep(cam.pullBack * 2 / 3); }
    await el.evaluate(e => e.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' }));
    for (let was = null, i = 0; i < 40; i++) { await sleep(100); const b = await el.boundingBox(); if (was && b && Math.abs(b.y - was.y) < .5 && Math.abs(b.x - was.x) < .5) break; was = b; }
  };
  // An element's own rectangle, and that of the group it belongs to (its row, its form, its card): the largest box
  // around it that is no more than camera.group of the window each way.
  const boxes = el => el.evaluate((e, most) => {
    const r = e.getBoundingClientRect(), box = b => ({ x: b.x, y: b.y, w: b.width, h: b.height }); let group = r;
    for (let a = e.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const b = a.getBoundingClientRect(); if (!b.width || !b.height) continue;
      if (b.width > innerWidth * most || b.height > innerHeight * most) break;
      if (b.left <= r.left + 1 && b.top <= r.top + 1 && b.right >= r.right - 1 && b.bottom >= r.bottom - 1) group = b;
    }
    return { rect: box(r), group: box(group) };
  }, cam.group);
  // Where to point for a target: a point as it is, or a spot a little off the centre of an element, with the element's
  // rectangle and the size a hand has to hit.
  const aim = async (target, opts = {}) => {
    if ('x' in Object(target)) { const rect = { x: target.x - 20, y: target.y - 20, w: 40, h: 40 }; return { goal: target, size: opts.width ?? 40, rect, group: rect }; }
    const el = await handle(target); await reveal(el);
    const { rect, group } = await boxes(el), ticks = await el.evaluate(e => e.matches('input[type=checkbox], input[type=radio], [role=checkbox], [role=radio], [role=switch], [role=menuitemcheckbox], [role=menuitemradio]'));
    return { goal: { x: rect.x + rect.w * (.4 + .2 * rand()), y: rect.y + rect.h * (.4 + .2 * rand()) }, size: Math.min(rect.w, rect.h), rect, group, ticks };
  };
  // Moves as long as a hand takes to hit the size. A step the page was too slow to take in time is left out, so the
  // move lasts as long on a slow machine as on a fast one.
  const reachTo = async ({ goal, size }, opts = {}) => {
    const began = Date.now(), way = reach(at, goal, { width: size, rand, speed: hand.speed, ...opts });
    for (const [i, p] of way.entries()) {
      if (i + 1 < way.length && Date.now() >= began + way[i + 1].at) continue;
      await put(p.x, p.y); const wait = began + p.at - Date.now(); if (wait > 0) await sleep(wait);
    }
  };
  const down = async () => { await page.mouse.down(); presses.push({ down: Date.now(), up: null }); };
  const up = async () => { await page.mouse.up(); presses.at(-1).up = Date.now(); };
  const focused = async () => { const el = (await page.evaluateHandle(() => document.activeElement === document.body ? null : document.activeElement)).asElement(); return el && boxes(el); };

  return {
    at,
    // Each action scrolls its target into the window first if it has to.
    to: async (target, opts) => { const from = await gap(), aimed = await aim(target, opts); look(aimed.group, named(target), { at: aimed.rect }); await reachTo(aimed, opts); done(from, `to ${named(target)}`); },
    // A person settles on a target for a moment before pressing, and holds the button for a tenth of a second.
    click: async (target, opts) => {
      const from = await gap(), aimed = await aim(target, opts); look(aimed.group, named(target), { at: aimed.rect });
      await reachTo(aimed, opts); await sleep(90 + 110 * rand()); await down(); await sleep(70 + 50 * rand()); await up();
      // A tick box, a radio button and a switch show what the click did under the pointer, so the pointer steps off them.
      if (aimed.ticks) { const { rect } = aimed; await sleep(160 + 80 * rand()); await reachTo({ goal: { x: Math.min(width - 2, rect.x + rect.w + 8), y: Math.min(height - 2, rect.y + rect.h + 8) }, size: 40 }, { ms: 240 }); }
      done(from, `click ${named(target)}`);
    },
    drag: async (from, end, opts = {}) => {
      const began = await gap(), a = await aim(from, { width: 12 }), b = await aim(end, { width: 12 }), x0 = Math.min(a.rect.x, b.rect.x), y0 = Math.min(a.rect.y, b.rect.y);
      look({ x: x0, y: y0, w: Math.max(a.rect.x + a.rect.w, b.rect.x + b.rect.w) - x0, h: Math.max(a.rect.y + a.rect.h, b.rect.y + b.rect.h) - y0 }, `${named(from)} to ${named(end)}`);
      await reachTo({ ...a, size: 12 }); await sleep(140); await down(); await sleep(80); await reachTo({ ...b, size: 12 }, opts); await sleep(120); await up(); done(began, `drag ${named(from)} to ${named(end)}`);
    },
    // Chooses in a select, by an option's text or its value. Headless Chrome draws no list for one, so the pointer
    // presses on the select and the choice shows in it; the page is told as it is when a person chooses.
    select: async (target, choice) => {
      const el = await handle(target), options = await el.evaluate(e => [...e.options ?? []].map(o => ({ value: o.value, text: o.textContent.trim() }))), option = options.find(o => o.text === choice) ?? options.find(o => o.value === choice);
      if (!option) throw new Error(`${named(target)} has no choice “${choice}”: it has ${options.map(o => o.text).join(', ') || 'none, and may not be a select'}`);
      const from = await gap(), aimed = await aim(el); look(aimed.group, named(target), { at: aimed.rect });
      await reachTo(aimed); await sleep(90 + 110 * rand());
      const press = { down: Date.now(), up: null }; presses.push(press); await sleep(70 + 50 * rand()); press.up = Date.now();
      await sleep(180 + 120 * rand()); await el.select(option.value);
      done(from, `select ${choice} in ${named(target)}`);
    },
    // Types into whatever has the keyboard's focus.
    type: async (text, opts = {}) => {
      const from = await gap(), field = await focused(); if (field) look(field.group, 'the field typed in', { at: field.rect });
      for (const { ch, wait } of keystrokes(text, { rand, ms: typing.ms, ...opts })) { await sleep(wait); await page.keyboard.type(ch); }
      done(from, `type ${[...text].length} characters`);
    },
    // From now, the camera moves over `ms` to frame a rectangle ({ x, y, w, h } in the window's CSS px), an element
    // (scrolled into the window first), or (null) the whole window. It returns once the move has begun, not ended.
    focus: async (target, ms = cam.focus) => {
      const el = target === null || 'w' in Object(target) ? null : await handle(target); if (el) await reveal(el);
      const t = Date.now(), rect = el ? (await boxes(el)).rect : target, on = target === null ? 'the whole window' : named(target);
      arrive(arrived); camera.push({ t, rect, ms, on }); close = rect !== null; settled = t + ms; marks.push({ from: t, t: t + ms, label: `camera on ${on}` });
    },
    // Hands the camera back to the actions after a framing the take asked for, which is otherwise kept while the
    // actions are in it: after focus(null), for good.
    follow: () => { camera.push({ t: Date.now(), follow: true, release: true, on: 'the actions' }); },
    // Names this moment, for a still of it as it is now.
    mark: label => { const t = Date.now(); marks.push({ from: t, t, at: true, label }); },
    // Leaves out what happens between skip() and resume(): a wait for a slow response, say.
    skip: () => { skips.push([Date.now(), null]); }, resume: () => { skips.at(-1)[1] = Date.now(); rested = Date.now(); },
    stop: async () => {
      if (begun) await gap();
      arrive(arrived);
      // What the last action led to is seen for longer than a pause between actions before the camera leaves it.
      if (follow && close && pause) await sleep(Math.max(0, rested + pause * 2 - Date.now()));
      if (follow && close) { const t = Date.now(); look(null, 'the whole window', { ms: cam.end }); marks.push({ from: t, t: t + cam.end, label: 'the whole window' }); await sleep(cam.end); }
      // The take ends on a still picture: some time after the last action, and after the camera's last move.
      if (pause) await sleep(Math.max(0, settled + pause * 3 - Date.now(), begun ? rested + pause * 3 - Date.now() : 0));
      const end = Date.now(); await cdp.send('Page.stopScreencast'); await sleep(300); await Promise.all(writes);
      marks.sort((a, b) => a.t - b.t);
      const take = { dpr, width, height, start, end, frames, pointer, presses, camera, skips, marks: marks.map(m => ({ ...m, t: Math.min(m.t, end) })) }, rate = rates(take);
      writeFileSync(join(dir, 'take.json'), JSON.stringify(take));
      if (wrong.length) throw new Error(`${wrong.length} of the take's ${frames.length} frames are ${wrong[0]}, not ${width * dpr}x${height * dpr}: the page lost its viewport's size during the take, as it does when another page is opened in its browser context`);
      if (!quiet) console.log(`${dir} ${width * dpr}x${height * dpr}, ${describe(rate)}`);
      return rate;
    },
  };
}
