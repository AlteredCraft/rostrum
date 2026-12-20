// Film: "Film creating and sending an invoice, for our landing page hero. Start on the
// invoices list, make a new invoice for one of our clients with two line items, save it,
// then send it. End on the sent invoice. Also give me a poster image for the video tag
// and a GIF of the same thing for the README."
// npx rostrum rehearse captures/send-invoice.mjs, then npx rostrum film captures/send-invoice.mjs
import { open, film, sleep } from '@alteredcraft/rostrum';

const { browser, page } = await open({ width: 1280, height: 800, dpr: 3, scheme: 'light' });
await page.goto('http://localhost:4310/login');
await page.type('#email', process.env.DEMO_EMAIL);
await page.type('#password', process.env.DEMO_PASSWORD);
await Promise.all([page.waitForNavigation(), page.click('button[type=submit]')]);

// Back to the seeded data, so the new invoice is INV-1043 on every run.
await page.evaluate(() => fetch('/api/dev/reset', { method: 'POST' }));
await page.goto('http://localhost:4310/invoices');
await page.waitForSelector('[data-testid="invoices-table"] tbody tr');

const f = await film(page, 'takes/send-invoice', { hide: ['.dev-badge'] });
// Open the dialog from the whole window, then close in on it: closing in on the
// button first films the dialog fading in behind a blurred, cropped list.
await f.focus(null, 0);
await f.click('::-p-aria([name="New invoice"][role="button"])');
await f.focus('dialog');
await f.wait('select[name="clientId"]:not([disabled])');
await f.select('select[name="clientId"]', 'Larkspur Coffee Co.');
await f.click('input[name="description"]');
await f.type('Holiday menu illustrations');
await f.click('input[name="rate"]');
await f.type('1400');
await f.click('::-p-aria([name="Add line item"][role="button"])');
await f.type('Print production');
await f.click('div.line-item:nth-child(2) input[name="rate"]');
await f.type('240');
f.follow();
await f.click('::-p-aria([name="Create invoice"][role="button"])');
// Frame the invoice's number, status and Send together, so Draft turning to Sent is seen.
await f.wait('::-p-aria([name="Send"][role="button"])');
await f.focus('#view > header');
await f.click('::-p-aria([name="Send"][role="button"])');
// Sending waits 2.5-4 s on the mail provider: show the spinner briefly, cut the rest.
await sleep(800);
f.skip();
await f.wait('::-p-aria([name="Mark as paid"][role="button"])');
f.resume();
// Short, so the "sent to" toast (up for 4 s) is still showing in the final view.
await sleep(600);
await f.stop();
await browser.close();
