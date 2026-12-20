import { tabView } from './src/detail-crops.ts';
import { mkdir } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { pointer } from './src/drag-path.ts';

// Use genuine Chrome drags. The proxy is a clone of the exact pressed node,
// so the Play title, six-dot handle and bookmark each produce different art.
export async function captureDrags(page) {
  await mkdir('public/drag', { recursive: true });
  const move = async (frame) => {
    const { x, y } = pointer(frame);
    await page.mouse.move(x, y);
  };
  const still = async (name) => page.screenshot({ path: 'public/drag/' + name + '.png' });
  async function drag(from, to, source, target) {
    await move(from);
    await page.mouse.down();
    let last;
    for (let frame = from; frame < to; frame++) {
      const { name } = pointer(frame);
      if (name === last) continue;
      await move(frame);
      await still(name);
      last = name;
    }
    assert.equal(await page.locator(source).count(), 1, 'Wrong drag source');
    assert.equal(await page.locator(target).count(), 1, 'Wrong drop target');
    await page.mouse.up();
  }
  await move(539);
  await still('hover');
  await drag(
    540,
    630,
    '.drag-source-active[data-bookmark-id="figma"]',
    '[data-category-id="Design"] .card-drop-indicator',
  );
  await page.waitForSelector('[data-category-id="Design"] [data-bookmark-id="figma"]:first-child');
  await move(699);
  await still('moved');
  await drag(
    750,
    810,
    '.dragging-category[data-category-id="Play"]',
    '.group-drop-target[data-category-id="Design"]',
  );
  await page.waitForSelector('.tab-active[data-tab-category-id="Design"]');
  assert.equal(await page.locator('.tab[data-tab-category-id="Play"]').count(), 1);
}

// Reopen the same grouped layout at a higher density for the 3.2× push-in.
export async function captureTabs(page) {
  await mkdir('public/drag', { recursive: true });
  const shot = async (name, frame) => {
    const { x, y } = pointer(frame);
    await page.mouse.move(x, y);
    const image = await page.screenshot({ path: 'public/drag/' + name + '.png', clip: tabView });
    assert.equal(image.readUInt32BE(16), tabView.width * 7, 'Expected a high resolution tab crop');
  };
  await page.waitForSelector('.tab-active[data-tab-category-id="Design"]');
  await shot('group', 810);
  await shot('tab', 873);
  const { x, y } = pointer(900);
  await page.mouse.click(x, y);
  await page.waitForSelector('.tab-active[data-tab-category-id="Play"]');
  await shot('play', 946);
}
