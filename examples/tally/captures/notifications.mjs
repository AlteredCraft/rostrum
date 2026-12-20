// Film: "Make a GIF for the changelog of turning on the weekly summary and automatic late fees in
// settings. Keep it under ten seconds."
// npx rostrum rehearse captures/notifications.mjs, then npx rostrum film captures/notifications.mjs
import { open, film } from '@alteredcraft/rostrum';

const { browser, page } = await open({ width: 1280, height: 800, dpr: 3 });
await page.goto('http://localhost:4310/login');
await page.type('#email', process.env.DEMO_EMAIL);
await page.type('#password', process.env.DEMO_PASSWORD);
await Promise.all([page.waitForNavigation(), page.click('button[type=submit]')]);

// Back to the seeded settings, where both switches are off.
await page.evaluate(() => fetch('/api/dev/reset', { method: 'POST' }));
await page.goto('http://localhost:4310/settings');
// The clip starts on the notifications, with all four switches in the window.
await page.waitForSelector('button[name="lateFees"]');
await page.$eval('button[name="lateFees"]', (lowest) => lowest.closest('section').scrollIntoView({ block: 'end' }));

const f = await film(page, 'takes/notifications', { hide: ['.dev-badge'] });
await f.click('button[name="weeklySummary"]');
await f.click('button[name="lateFees"]');
await f.stop();
await browser.close();
