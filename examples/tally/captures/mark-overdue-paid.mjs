// Film: "For a square social post, in our dark theme: on the invoices list, filter to overdue,
// mark the oldest overdue invoice as paid, then go to the dashboard so people see the totals.
// Keep it short."
// npx rostrum rehearse captures/mark-overdue-paid.mjs, then npx rostrum film captures/mark-overdue-paid.mjs
import { open, film, sleep } from '@alteredcraft/rostrum';

// Square, but wider than 900: below about 1120 the invoices table is clipped and hides
// the Amount and Status columns and the "Mark as paid" buttons.
const { browser, page } = await open({ width: 1200, height: 1200, dpr: 3, scheme: 'dark' });
await page.goto('http://localhost:4310/login');
await page.type('#email', process.env.DEMO_EMAIL);
await page.type('#password', process.env.DEMO_PASSWORD);
await Promise.all([page.waitForNavigation(), page.click('button[type=submit]')]);

// Back to the seeded data, so INV-1035 and INV-1036 are overdue on every run.
await page.evaluate(() => fetch('/api/dev/reset', { method: 'POST' }));
await page.goto('http://localhost:4310/invoices');
await page.waitForSelector('#invoice-1035');

// A wider group keeps the whole invoice row (number, client, amount) in frame when its
// "Mark as paid" button is clicked, so the viewer can tell which invoice was paid.
const f = await film(page, 'takes/mark-overdue-paid', { hide: ['.dev-badge'], camera: { group: 0.8 } });
await f.select('select[name="status"]', 'Overdue');
// INV-1035 is the oldest overdue invoice in the seed data (15 days late).
await f.click('#invoice-1035 button[aria-label="Mark as paid"]');
await f.wait('#invoice-1035', { gone: true });
await f.click('::-p-aria([name="Dashboard"][role="link"])');
await f.wait('[data-testid="stat-paid"]');
// Long enough to read the three totals before the clip ends.
await sleep(3000);
await f.stop();
await browser.close();
