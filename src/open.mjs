import puppeteer from 'puppeteer-core';

// A headless Chrome with one page, sized in CSS pixels, whose frames come at `dpr` device pixels to a CSS pixel.
// They do only when Chrome's forced scale factor and the page's emulated one agree, so both are set here.
// Chrome is the installed Google Chrome unless `chrome` (or CHROME) gives another executable.
export async function open({ width = 1280, height = 800, dpr = 3, chrome = process.env.CHROME, args = [] } = {}) {
  const browser = await puppeteer.launch({
    ...(chrome ? { executablePath: chrome } : { channel: 'chrome' }), headless: true,
    args: ['--hide-scrollbars', '--force-color-profile=srgb', `--force-device-scale-factor=${dpr}`, `--window-size=${width},${height}`, ...args],
  });
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: dpr });
  return { browser, context, page };
}
