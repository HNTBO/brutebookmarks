import { test, expect, Page } from './fixtures/browser';

/** Enough bookmarks that the page scrolls at the test viewport height. */
const SEED = JSON.stringify(Array.from({ length: 6 }, (_, c) => ({
  id: `sr-cat-${c}`, name: `Category ${c}`, order: c + 1,
  bookmarks: Array.from({ length: 8 }, (_, b) => ({
    id: `sr-bm-${c}-${b}`, title: `Site ${c}-${b}`, url: `https://example.com/${c}/${b}`, iconPath: null, order: b + 1,
  })),
})));

const WIDTH = 1280;
const HEIGHT = 500;
/** A point on the page, well away from the scrollbar. */
const PAGE_POINT = { x: 640, y: 250 } as const;
/** x of the middle of the 8px scrollbar at the right edge. */
const BAR_X = WIDTH - 4;

// Headless Chromium hides native scrollbars by default; keep them so the test
// can prove the native page scrollbar is replaced, not just hidden by the runner.
test.use({
  launchOptions: [async ({ launchOptions }, use) => {
    await use({ ...launchOptions, ignoreDefaultArgs: ['--hide-scrollbars'] });
  }, { scope: 'worker' }],
});

async function setup(page: Page): Promise<void> {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await page.addInitScript((seed) => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', seed);
  }, SEED);
  await page.goto('/');
  await page.waitForSelector('.bookmark-card');
}

/** Wait for the next painted frame. */
const nextFrame = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
}));

/** Brightness (r+g+b) of one screen pixel. */
async function pixel(page: Page, x: number, y: number): Promise<number> {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return r + g + b;
  }, png.toString('base64'));
}

/** Middle of the thumb, in viewport coordinates. */
const thumbCenterY = (page: Page) => page.locator('.page-scrollbar-thumb').evaluate((el) => {
  const r = el.getBoundingClientRect();
  return Math.round(r.top + r.height / 2);
});

test('the scrollbar shows only while hovering the right edge and hides at once', async ({ page }) => {
  await setup(page);
  const html = page.locator('html');
  await expect(html).toHaveClass(/scrollbar-autohide/);

  // The native page scrollbar is gone; the page still scrolls.
  expect(await page.evaluate(() => ({
    nativeWidth: window.innerWidth - document.documentElement.clientWidth,
    scrolls: document.documentElement.scrollHeight > window.innerHeight,
  }))).toEqual({ nativeWidth: 0, scrolls: true });

  await page.mouse.move(PAGE_POINT.x, PAGE_POINT.y);
  await nextFrame(page);
  const y = await thumbCenterY(page);
  const background = await pixel(page, BAR_X, y);

  await page.mouse.move(BAR_X, PAGE_POINT.y);
  await nextFrame(page);
  expect(await pixel(page, BAR_X, y)).toBeGreaterThan(background + 30);

  // No retries: the thumb must be gone on the very next frame.
  await page.mouse.move(PAGE_POINT.x, PAGE_POINT.y);
  await nextFrame(page);
  expect(await pixel(page, BAR_X, y)).toBe(background);
  await expect(html).not.toHaveClass(/scrollbar-revealed/);
});

test('the margin beside the scrollbar reveals it, and a press there does not hold it open (#32)', async ({ page }) => {
  await setup(page);
  const html = page.locator('html');

  await page.mouse.move(WIDTH - 15, PAGE_POINT.y);
  await expect(html).toHaveClass(/scrollbar-revealed/);
  await page.mouse.down();
  await page.mouse.move(PAGE_POINT.x, PAGE_POINT.y, { steps: 4 });
  await expect(html).not.toHaveClass(/scrollbar-revealed/);
  await page.mouse.up();
});

test('dragging the thumb scrolls the page and keeps it visible until release (#33)', async ({ page }) => {
  await setup(page);
  const html = page.locator('html');
  const y = await thumbCenterY(page);

  await page.mouse.move(BAR_X, y);
  await page.mouse.down();
  await page.mouse.move(BAR_X, y + 60, { steps: 4 });
  await page.mouse.move(PAGE_POINT.x, y + 120, { steps: 4 });
  await expect(html).toHaveClass(/scrollbar-revealed/);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);

  await page.mouse.up();
  await expect(html).not.toHaveClass(/scrollbar-revealed/);
});

test('a click on the track pages down', async ({ page }) => {
  await setup(page);
  const y = await thumbCenterY(page);
  await page.mouse.move(BAR_X, HEIGHT - 10);
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(HEIGHT / 2);
  expect(await thumbCenterY(page)).toBeGreaterThan(y);
});

test('losing window focus hides the scrollbar (#35)', async ({ page }) => {
  await setup(page);
  const html = page.locator('html');
  await page.mouse.move(BAR_X, PAGE_POINT.y);
  await expect(html).toHaveClass(/scrollbar-revealed/);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(html).not.toHaveClass(/scrollbar-revealed/);
  await page.mouse.move(PAGE_POINT.x, PAGE_POINT.y);
  await page.mouse.move(BAR_X, PAGE_POINT.y);
  await expect(html).toHaveClass(/scrollbar-revealed/);
});

test('touch devices keep the native scrollbar', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 700 } });
  const page = await context.newPage();
  await page.addInitScript((seed) => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', seed);
  }, SEED);
  await page.goto('/');
  await page.waitForSelector('.bookmark-card');
  await expect(page.locator('html')).not.toHaveClass(/scrollbar-autohide/);
  await expect(page.locator('.page-scrollbar')).toBeHidden();
  await context.close();
});
