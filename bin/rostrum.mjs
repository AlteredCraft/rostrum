#!/usr/bin/env node
import { render } from '../src/render.mjs';

const [command, dir, out, size, fps] = process.argv.slice(2);
if (command !== 'render' || !dir || !out) {
  console.error('rostrum render <take dir> <out.mp4> [width or WxH] [fps]\n  1920 wide at 60 frames a second unless given. CRF sets the quality (16 unless set; lower is better).');
  process.exit(1);
}
try { render(dir, out, { size, fps: fps ? +fps : 60 }); }
catch (e) { console.error(e.message); process.exit(1); }
