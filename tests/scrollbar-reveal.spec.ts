import { test, expect, Page } from './fixtures/browser';

/** Enough bookmarks that the page scrolls at the test viewport height. */
const SEED = JSON.stringify(Array.from({ length: 6 }, (_, c) => ({
  id: `sr-cat-${c}`, name: `Category ${c}`, order: c + 1,
  bookmarks: Array.from({ length: 8 }, (_, b) => ({
    id: `sr-bm-${c}-${b}`, title: `Site ${c}-${b}`, url: `https://example.com/${c}/${b}`, iconPath: null, order: b + 1,
  })),
})));

// Headless Chromium hides scrollbars by default; this test needs the real one.
test.use({
  launchOptions: [async ({ launchOptions }, use) => {
    await use({ ...launchOptions, ignoreDefaultArgs: ['--hide-scrollbars'] });
  }, { scope: 'worker' }],
});

async function setup(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.addInitScript((seed) => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', seed);
  }, SEED);
  await page.goto('/');
  await page.waitForSelector('.bookmark-card');
}

/** Brightness of the scrollbar column near the top of the viewport, where the thumb sits. */
async function thumbBrightness(page: Page): Promise<number> {
  const { left, width } = await page.evaluate(() => ({
    left: document.documentElement.clientWidth,
    width: window.innerWidth - document.documentElement.clientWidth,
  }));
  // page.screenshot() leaves out the scrollbar; a clipped surface capture keeps it.
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, clip: { x: left - 92, y: 0, width: 92 + width, height: 100, scale: 1 },
  });
  await cdp.detach();
  return page.evaluate(async ({ b64, x }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const [r, g, b] = ctx.getImageData(x, 40, 1, 1).data;
    return r + g + b;
  }, { b64: data, x: 92 + Math.floor(width / 2) });
}

test('page scrollbar appears only while hovering the right edge', async ({ page }) => {
  await setup(page);
  const widths = () => page.evaluate(() => ({
    scrollbar: window.innerWidth - document.documentElement.clientWidth,
    scrolls: document.documentElement.scrollHeight > window.innerHeight,
  }));
  const before = await widths();
  expect(before.scrolls).toBe(true);
  expect(before.scrollbar).toBeGreaterThan(0);

  const html = page.locator('html');
  await page.mouse.move(640, 250);
  await expect(html).toHaveClass(/scrollbar-autohide/);
  await expect(html).not.toHaveClass(/scrollbar-revealed/);
  const hidden = await thumbBrightness(page);

  await page.mouse.move(1280 - 3, 250);
  await expect(html).toHaveClass(/scrollbar-revealed/);
  await expect.poll(() => thumbBrightness(page)).toBeGreaterThan(hidden + 30);
  expect((await widths()).scrollbar).toBe(before.scrollbar);

  await page.mouse.move(640, 250);
  await expect(html).not.toHaveClass(/scrollbar-revealed/);
  await expect.poll(() => thumbBrightness(page)).toBe(hidden);
});
