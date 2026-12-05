// A take of form.html: the camera closes in on the form while an email is typed, then shows the whole window again.
// node examples/form.mjs takes/form && node bin/rostrum.mjs render takes/form form.mp4
import { open, film, sleep } from '../src/index.mjs';

const dir = process.argv[2] || 'takes/form';
const { browser, page } = await open({ width: 1280, height: 800, dpr: +(process.env.DPR || 3) });
await page.goto(new URL('./form.html', import.meta.url).href);

const f = await film(page, dir);
await sleep(800);
await f.focus('main', 1000);
await f.click('#email'); await sleep(250);
await f.type('ada@example.test'); await sleep(400);
await f.click('button'); await sleep(900);
await f.focus(null, 1000); await sleep(1500);
await f.stop();
await browser.close();
