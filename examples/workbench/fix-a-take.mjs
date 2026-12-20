// Film: "a button in the app was renamed, and a rehearsal of the take has failed: read which step failed and what the
// page calls the button now, put the new name in the take, and rehearse it again"
// node examples/workbench/fix-a-take.mjs && node bin/rostrum.mjs render takes/fix-a-take fix-a-take.mp4
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { film, sleep } from '../../src/index.mjs';
import { bench, takeDir } from './bench.mjs';

const was = 'Mark as paid', now = 'Record payment', take = 'captures/mark-overdue-paid.mjs';
const renamed = project => { for (const view of ['invoices.js', 'invoice-detail.js']) { const file = join(project, 'src', 'views', view); writeFileSync(file, readFileSync(file, 'utf8').replaceAll(was, now)); } };
const { page, command, lines, code, select, file, close } = await bench({ change: renamed });

// The clip starts on a rehearsal that has failed. The step waited ten seconds for the button first.
await command(null, `npx rostrum rehearse ${take}`);
const failed = await lines('Step 2, click', { rows: 1, wide: 640 });

const f = await film(page, takeDir('fix-a-take'), { typing: { ms: 55 } });
await f.focus(failed);
await sleep(3400);
await f.focus(await lines(`#invoice-1035 button[aria-label="${now}"]`, { wide: 640, scroll: false }));
await sleep(2600);

await f.click(file(take));
await page.waitForSelector('#body textarea');
const line = await code(`aria-label="${was}"`);
await f.focus(line);
await f.click({ x: line.x + 380, y: line.y + line.h / 2 });
await select(was, `aria-label="${was}"`);
await f.type(now, { ms: 110 });
await f.click('::-p-aria([name="Save"][role="button"])');
await command(f, `npx rostrum rehearse ${take}`, { slow: true });
await f.focus(await lines('Rehearsed 5 steps', { wide: 640 }));
await sleep(2400);
await f.stop();
await close();
