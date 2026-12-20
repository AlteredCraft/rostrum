// Film: "show the lines of a take that say what happens, film it, render it, and watch the clip"
// node examples/workbench/first-clip.mjs && node bin/rostrum.mjs render takes/first-clip first-clip.mp4
import { film, sleep } from '../../src/index.mjs';
import { bench, takeDir } from './bench.mjs';

const { page, command, code, file, close } = await bench();
// The clip starts with the take open.
await page.click(file('captures/notifications.mjs'));
await page.waitForSelector('#body textarea');

// Commands are typed quicker than a form is filled in.
const f = await film(page, takeDir('first-clip'), { typing: { ms: 55 } });
await f.focus(await code('const f = await film', 'await f.stop()'));
await sleep(3800);
await command(f, 'npx rostrum film captures/notifications.mjs', { slow: true });
await command(f, 'npx rostrum render takes/notifications notifications.mp4', { slow: true });
await f.click(file('notifications.mp4'));
// The clip the project just made plays in the viewer, so the camera goes to it for as long as it runs.
await f.focus('#body video');
await page.waitForFunction(() => document.querySelector('video')?.ended, { timeout: 60000 });
await f.stop();
await close();
