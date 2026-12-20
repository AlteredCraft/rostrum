// Film: "list what a take can act on, then check the take from a sheet of stills"
// node examples/workbench/check.mjs && node bin/rostrum.mjs render takes/check check.mp4
import { film, sleep } from '../../src/index.mjs';
import { bench, takeDir } from './bench.mjs';

const { page, app, command, file, close } = await bench({ filmed: true });
const f = await film(page, takeDir('check'));
await command(f, `npx rostrum targets ${app}`, { slow: true });
await sleep(2500);
await command(f, 'npx rostrum stills takes/join takes/join/stills.png', { slow: true });
await sleep(2000);
await f.click(file('takes/join/stills.png'));
await f.focus('#viewer');
await sleep(3500);
await f.stop();
await close();
