import puppeteer from 'puppeteer-core';

// A headless Chrome with one page, sized in CSS pixels, whose frames come at `dpr` device pixels to a CSS pixel.
// They do only when Chrome's forced scale factor and the page's emulated one agree, so both are set here.
// Chrome is the installed Google Chrome unless `chrome` (or CHROME) gives another executable.
// `scheme` is the colour scheme the page is told the viewer prefers, 'light' or 'dark': light unless given, whatever
// the machine is set to, so a take films the same on each.
// A rehearsal (ROSTRUM_REHEARSE) records nothing, so its page is opened at one device pixel, which is quicker.
export async function open({ width = 1280, height = 800, dpr = 3, chrome = process.env.CHROME, args = [], scheme = 'light' } = {}) {
  if (process.env.ROSTRUM_REHEARSE) dpr = 1;
  const browser = await puppeteer.launch({
    ...(chrome ? { executablePath: chrome } : { channel: 'chrome' }), headless: true,
    args: ['--hide-scrollbars', '--force-color-profile=srgb', `--force-device-scale-factor=${dpr}`, `--window-size=${width},${height}`, ...args],
  });
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: dpr });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
  return { browser, context, page };
}
