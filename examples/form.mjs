// A take of form.html. The camera closes in on the form when the email is clicked, stays for the typing and the
// button, and shows the whole window again before the take stops.
// node examples/form.mjs takes/form && node bin/rostrum.mjs render takes/form form.mp4
import { open, film } from '../src/index.mjs';

const dir = process.argv[2] || 'takes/form';
const { browser, page } = await open({ width: 1280, height: 800, dpr: +(process.env.DPR || 3) });
await page.goto(new URL('./form.html', import.meta.url).href);

const f = await film(page, dir);
await f.click('#email');
await f.type('ada@example.test');
await f.click('::-p-aria([name="Join"][role="button"])');
await f.stop();
await browser.close();
