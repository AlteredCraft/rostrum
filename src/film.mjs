// Records a take for render.mjs, which draws the pointer and moves the camera afterwards:
// - the page's frames, lossless and without a pointer, at the page's device pixels, so a close-up stays sharp;
// - where the pointer was and when it pressed, moved and typed at a person's pace (human.mjs);
// - what the camera should frame from when (focus), and the stretches to leave out (skip, resume).
// const f = await film(page, dir); … await f.stop();
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { seeded, reach, keystrokes } from './human.mjs';
import { rates, describe } from './rate.mjs';
import { pngSize, sized } from './png.mjs';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

// The pointer render.mjs draws, up and pressed: 64 CSS px square with the arrow's tip at its centre.
const arrow = (scale, ring) => `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${ring ? '<circle cx="32" cy="32" r="15" fill="rgb(59 91 219 / 22%)" stroke="rgb(59 91 219 / 80%)" stroke-width="1.5"/>' : ''}
  <g transform="translate(32 32) scale(${scale}) translate(-4 -2)" style="filter:drop-shadow(0 1px 1.5px rgb(0 0 0 / 40%))"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.4-3.6-6.9L4 20z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></g></svg>`;

// `hide` lists selectors kept out of the recording on this page and the ones the take goes on to: Next.js's dev badge
// unless told otherwise. `seed` fixes how the pointer bows and the typing varies; `x` and `y` are where the pointer starts.
export async function film(page, dir, { seed = 1, x, y, hide = ['nextjs-portal'], quiet = false } = {}) {
  const viewport = page.viewport();
  if (!viewport) throw new Error('The page has no viewport set: open it with open()');
  const { width, height, deviceScaleFactor: dpr = 1 } = viewport, rand = seeded(seed);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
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

  const cdp = await page.createCDPSession(), frames = [], pointer = [], presses = [], camera = [], skips = [], writes = [], wrong = []; let n = 0, first;
  const firstFrame = new Promise(resolve => { first = resolve; });
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const png = Buffer.from(data, 'base64'), file = `f${String(n++).padStart(6, '0')}.png`; frames.push({ t: Math.round(metadata.timestamp * 1000), file });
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

  const box = async target => (typeof target === 'string' ? await page.waitForSelector(target, { visible: true }) : target).boundingBox();
  // Moves to a point, or to a spot a little off the centre of an element, as long as a hand takes to hit its size.
  const to = async (target, opts = {}) => {
    let goal = target, size = opts.width ?? 40;
    if (!('x' in Object(target))) { const b = await box(target); goal = { x: b.x + b.width * (.4 + .2 * rand()), y: b.y + b.height * (.4 + .2 * rand()) }; size = Math.min(b.width, b.height); }
    const began = Date.now();
    for (const p of reach(at, goal, { width: size, rand, ...opts })) { await put(p.x, p.y); const wait = began + p.at - Date.now(); if (wait > 0) await sleep(wait); }
  };
  const down = async () => { await page.mouse.down(); presses.push({ down: Date.now(), up: null }); };
  const up = async () => { await page.mouse.up(); presses.at(-1).up = Date.now(); };
  const rect = async target => { if (target === null || 'w' in Object(target)) return target; const b = await box(target); return { x: b.x, y: b.y, w: b.width, h: b.height }; };

  return {
    to, at,
    // A person settles on a target for a moment before pressing, and holds the button for a tenth of a second.
    click: async (target, opts) => { await to(target, opts); await sleep(90 + 110 * rand()); await down(); await sleep(70 + 50 * rand()); await up(); },
    drag: async (from, end, opts = {}) => { await to(from, { width: 12 }); await sleep(140); await down(); await sleep(80); await to(end, { width: 12, ...opts }); await sleep(120); await up(); },
    type: async (text, opts = {}) => { for (const { ch, wait } of keystrokes(text, { rand, ...opts })) { await sleep(wait); await page.keyboard.type(ch); } },
    // From now, the camera moves over `ms` to frame a rectangle ({ x, y, w, h } in CSS px), an element, or (null) the whole window.
    focus: async (target, ms = 900) => { camera.push({ t: Date.now(), rect: await rect(target), ms }); },
    // Leaves out what happens between skip() and resume(): a wait for a slow response, say.
    skip: () => { skips.push([Date.now(), null]); }, resume: () => { skips.at(-1)[1] = Date.now(); },
    stop: async () => {
      const end = Date.now(); await cdp.send('Page.stopScreencast'); await sleep(300); await Promise.all(writes);
      const take = { dpr, width, height, start, end, frames, pointer, presses, camera, skips }, rate = rates(take);
      writeFileSync(join(dir, 'take.json'), JSON.stringify(take));
      if (wrong.length) throw new Error(`${wrong.length} of the take's ${frames.length} frames are ${wrong[0]}, not ${width * dpr}x${height * dpr}: the page lost its viewport's size during the take, as it does when another page is opened in its browser context`);
      if (!quiet) console.log(`${dir} ${width * dpr}x${height * dpr}, ${describe(rate)}`);
      return rate;
    },
  };
}
