// Film: "the app's colour changes: run the same take again, and watch the clip that comes out"
// node examples/workbench/film-again.mjs && node bin/rostrum.mjs render takes/film-again film-again.mp4
import { film, sleep } from '../../src/index.mjs';
import { bench, takeDir } from './bench.mjs';

const was = '#2f5d50', now = '#4338ca';
const { page, command, code, select, file, close } = await bench({ rendered: 'notifications', also: ['src/styles.css'] });
// The clip starts on the last frame of the clip as it was, in the app's first colour.
await page.click(file('notifications.mp4'));
await page.waitForFunction(() => document.querySelector('video')?.ended, { timeout: 60000 });

const f = await film(page, takeDir('film-again'), { typing: { ms: 55 } });
await f.click(file('src/styles.css'));
await page.waitForSelector('#body textarea');
const line = await code(`--accent: ${was}`);
await f.focus(line);
await f.click({ x: line.x + 150, y: line.y + line.h / 2 });
await select(was);
await f.type(now, { ms: 120 });
await f.click('::-p-aria([name="Save"][role="button"])');
await command(f, 'npx rostrum film captures/notifications.mjs', { slow: true });
await command(f, 'npx rostrum render takes/notifications notifications.mp4', { slow: true });
await f.click(file('notifications.mp4'));
await f.focus('#body video');
await page.waitForFunction(() => document.querySelector('video')?.ended, { timeout: 60000 });
await f.stop();
await close();
