// Film: "list the settings, slow the camera for this project, and see the setting in force"
// node examples/workbench/settings.mjs && node bin/rostrum.mjs render takes/settings settings.mp4
import { film, sleep } from '../../src/index.mjs';
import { bench, takeDir } from './bench.mjs';

const { page, command, file, close } = await bench({ json: '{}\n' });
const row = text => page.evaluateHandle(text => [...document.querySelectorAll('#log div')].findLast(d => d.textContent.includes(text)), text);
const f = await film(page, takeDir('settings'));
await command(f, 'npx rostrum settings');
await sleep(3000);
await f.click(file('rostrum.json'));
await f.click('::-p-aria([name="rostrum.json"][role="textbox"])');
// What the file held is replaced, not added to.
await page.$eval('textarea', t => t.select());
await f.type('{ "camera": { "move": 1400 } }');
await f.click('::-p-aria([name="Save"][role="button"])');
await command(f, 'npx rostrum settings');
// The row is in the window but scrolled out of the terminal, which focus() does not look for.
const changed = await row('camera.move'); await changed.evaluate(e => e.scrollIntoView({ block: 'center' }));
await f.focus(changed);
await sleep(3000);
await f.stop();
await close();
