// Film: "read a take, run it, render it, and watch the clip"
// node examples/workbench/first-clip.mjs && node bin/rostrum.mjs render takes/first-clip first-clip.mp4
import { film, sleep } from '../../src/index.mjs';
import { bench, takeDir } from './bench.mjs';

const { page, command, file, close } = await bench();
const f = await film(page, takeDir('first-clip'));
await f.click(file('captures/join.mjs'));
await sleep(2500);
await command(f, 'node captures/join.mjs', { slow: true });
await sleep(1200);
await command(f, 'npx rostrum render takes/join join.mp4', { slow: true });
await sleep(1200);
await f.click(file('join.mp4'));
// The clip the project just made plays in the viewer, so the camera goes to it for as long as it runs.
await f.focus('#viewer');
await page.waitForFunction(() => document.querySelector('video')?.ended, { timeout: 60000 });
await f.stop();
await close();
