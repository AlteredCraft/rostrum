#!/usr/bin/env node
import { relative } from 'node:path';

const usage = `Check that a project can film, and look at a page:
rostrum doctor [url]
  Checks what Rostrum needs (Node, Chrome, ffmpeg, the project's settings) and, given a URL, that the app answers there.
rostrum targets <url> [WxH]
  Lists what a take can act on and frame on a page, each with a selector: 1280x800 unless given.

Make a take:
rostrum rehearse <take.mjs> [arguments for the take]
  Runs a take's steps at once and records nothing. Lists what the page holds when film() is called, then says what
  each step caused: requests, a new page, what appeared and went. A step that fails says what the page held instead.
rostrum film <take.mjs> [arguments for the take]
  Runs a take's script and writes a sheet of stills for each take it filmed, as stills does. Both read ./.env if there.
rostrum stills <take dir> [out.png] [--every ms] [--from seconds] [--to seconds] [--width px] [--columns n]
  Writes one picture of the clip's moments side by side, and lists them: for checking a take without watching it.
  <take dir>/stills.png unless given. With --every, the moments are the clip at that interval, between --from and --to.
  Each still is 640 wide, 3 to a row, unless given.

Make what is published:
rostrum render <take dir> <out.mp4 | out.webm | out.gif> [width or WxH] [fps]
  Renders a take. A video is 1920 wide at 60 frames a second unless given or set, a GIF 800 wide at 15. CRF sets a
  video's quality (16 unless set; lower is better).
rostrum still <take dir> <out.png | out.jpg> [--at seconds | label | start | end] [--width px]
  Writes one moment of the clip at the clip's size, for a poster: the end unless given. A label is one stills lists.

rostrum settings
  Lists what sets a take's pace and framing (how fast the camera moves, the pause between actions, the typing), with
  each value and how to change it: in rostrum.json for a project, or as options for one take.
rostrum skill [dir]
  Copies the skill that teaches a coding agent to write and check takes into dir: .claude/skills unless given.`;

const [command, ...given] = process.argv.slice(2), args = [], flags = {};
if (['--help', '-h'].includes(command) || ['--help', '-h'].includes(given[0])) { console.log(usage); process.exit(0); }
for (let i = 0; i < given.length; i++) if (given[i].startsWith('--')) flags[given[i].slice(2)] = given[++i]; else args.push(given[i]);
const number = name => { if (flags[name] === undefined) return undefined; if (!Number.isFinite(+flags[name])) throw new Error(`--${name} takes a number`); return +flags[name]; };
const here = path => { const from = relative(process.cwd(), path); return from && !from.startsWith('..') ? from : path; };
try {
  if (command === 'render' && args.length >= 2) {
    const { render } = await import('../src/render.mjs'), [dir, out, size, fps] = args;
    render(dir, out, { size, ...(fps && { fps: +fps }) });
  } else if (command === 'stills' && args.length >= 1) {
    const { stills } = await import('../src/render.mjs'), [dir, out] = args;
    stills(dir, out, { every: number('every'), from: number('from'), to: number('to'), width: number('width'), columns: number('columns') });
  } else if (command === 'still' && args.length >= 2) {
    const { still } = await import('../src/render.mjs'), [dir, out] = args, at = flags.at;
    still(dir, out, { ...(at !== undefined && { at: at !== '' && Number.isFinite(+at) ? +at : at }), ...(flags.width && { size: String(number('width')) }) });
  } else if ((command === 'rehearse' || command === 'film') && given.length >= 1) {
    // What follows the script is the take's own, flags and all.
    const { run } = await import('../src/run.mjs'), [script, ...rest] = given, { status, dirs } = run(script, rest, { rehearse: command === 'rehearse' });
    if (status) process.exit(status);
    if (command === 'film') {
      if (!dirs.length) throw new Error(`${script} ran and filmed nothing: a take calls film() and, when it is done, stop()`);
      const { stills } = await import('../src/render.mjs');
      for (const dir of dirs.map(here)) {
        const { tiles, out } = stills(dir);
        console.log(`The clip is ${tiles.at(-1).seconds.toFixed(1)} seconds long. Read ${out} to check it, then: npx rostrum render ${dir} <out.mp4>`);
      }
    }
  } else if (command === 'doctor') {
    const { doctor, reported } = await import('../src/doctor.mjs'), found = await doctor({ url: args[0] });
    console.log(reported(found)); if (!found.ok) process.exit(1);
  } else if (command === 'targets' && args.length >= 1) {
    const { open } = await import('../src/open.mjs'), { targets, listed } = await import('../src/targets.mjs');
    const [url, size = '1280x800'] = args, [width, height] = size.split('x').map(Number), { browser, page } = await open({ width, height, dpr: 1 });
    try {
      await page.goto(url, { waitUntil: 'networkidle2' });
      console.log(listed(await targets(page), { title: `${await page.title()} — ${page.url()}`, width, height }));
    } finally { await browser.close(); }
  } else if (command === 'settings') {
    console.log((await import('../src/settings.mjs')).described());
  } else if (command === 'skill') {
    const { cpSync } = await import('node:fs'), { join } = await import('node:path'), to = join(args[0] ?? '.claude/skills', 'rostrum');
    cpSync(new URL('../skills/rostrum', import.meta.url), to, { recursive: true });
    console.log(`${join(to, 'SKILL.md')} written`);
  } else if (!command || command === 'help') console.log(usage);
  else { console.error(usage); process.exit(1); }
} catch (e) { console.error(e.message); process.exit(1); }
