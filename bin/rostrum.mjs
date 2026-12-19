#!/usr/bin/env node
const usage = `rostrum render <take dir> <out.mp4> [width or WxH] [fps]
  Renders a take: 1920 wide at 60 frames a second unless given or set. CRF sets the quality (16 unless set; lower is better).
rostrum stills <take dir> <out.png> [--every ms] [--from seconds] [--to seconds] [--width px] [--columns n]
  Writes one picture of the clip's moments side by side, and lists them: for checking a take without watching it.
  With --every, the moments are the clip at that interval, between --from and --to. Each still is 640 wide, 3 to a row,
  unless given.
rostrum targets <url> [WxH]
  Lists what a take can act on and frame on a page, each with a selector: 1280x800 unless given.
rostrum settings
  Lists what sets a take's pace and framing (how fast the camera moves, the pause between actions, the typing), with
  each value and how to change it: in rostrum.json for a project, or as options for one take.
rostrum skill [dir]
  Copies the skill that teaches a coding agent to write and check takes into dir: .claude/skills unless given.`;

const [command, ...given] = process.argv.slice(2), args = [], flags = {};
for (let i = 0; i < given.length; i++) if (given[i].startsWith('--')) flags[given[i].slice(2)] = given[++i]; else args.push(given[i]);
const number = name => { if (flags[name] === undefined) return undefined; if (!Number.isFinite(+flags[name])) throw new Error(`--${name} takes a number`); return +flags[name]; };
try {
  if (command === 'render' && args.length >= 2) {
    const { render } = await import('../src/render.mjs'), [dir, out, size, fps] = args;
    render(dir, out, { size, ...(fps && { fps: +fps }) });
  } else if (command === 'stills' && args.length >= 2) {
    const { stills } = await import('../src/render.mjs'), [dir, out] = args;
    stills(dir, out, { every: number('every'), from: number('from'), to: number('to'), width: number('width'), columns: number('columns') });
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
