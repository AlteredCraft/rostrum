// The steps of examples/tally/captures/send-invoice.mjs done with Puppeteer alone and recorded with its own recorder,
// for the page's comparison: no pointer, no pacing, no camera, and the wait on the mail provider left in.
// Run from examples/tally with Tally running: node --env-file=.env ../../site/plain-recording.mjs <out.mp4>
import puppeteer from 'puppeteer-core';
import { setTimeout as sleep } from 'node:timers/promises';

const out = process.argv[2] ?? 'send-invoice-plain.mp4', app = 'http://localhost:4310';
const browser = await puppeteer.launch({ channel: 'chrome', headless: true, args: ['--hide-scrollbars', '--force-color-profile=srgb'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 2 });
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
await page.goto(`${app}/login`);
await page.type('#email', process.env.DEMO_EMAIL);
await page.type('#password', process.env.DEMO_PASSWORD);
await Promise.all([page.waitForNavigation(), page.click('button[type=submit]')]);
await page.evaluate(() => fetch('/api/dev/reset', { method: 'POST' }));
await page.goto(`${app}/invoices`);
await page.waitForSelector('[data-testid="invoices-table"] tbody tr');
await page.addStyleTag({ content: '.dev-badge { display: none }' });

const recording = await page.record({ path: out, fps: 60, maxWidth: 2560, maxHeight: 1600 });
await sleep(700);
await page.click('::-p-aria([name="New invoice"][role="button"])');
await page.waitForSelector('select[name="clientId"]:not([disabled])');
const client = await page.$eval('select[name="clientId"]', select => [...select.options].find(o => o.text === 'Larkspur Coffee Co.').value);
await page.select('select[name="clientId"]', client);
await page.type('input[name="description"]', 'Holiday menu illustrations');
await page.type('input[name="rate"]', '1400');
await page.click('::-p-aria([name="Add line item"][role="button"])');
await page.keyboard.type('Print production');
await page.type('div.line-item:nth-child(2) input[name="rate"]', '240');
await page.click('::-p-aria([name="Create invoice"][role="button"])');
await (await page.waitForSelector('::-p-aria([name="Send"][role="button"])')).click();
await page.waitForSelector('::-p-aria([name="Mark as paid"][role="button"])');
await sleep(1500);
await recording.stop();
await browser.close();
