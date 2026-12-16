import { sizeAt, lastSample } from './src/size-path.ts';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

export async function makeArtwork(page) {
  // Rasterize the same site SVGs at print resolution, before they are scaled by the app.
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 6 * 384;
    canvas.height = 5 * 384;
    const c = canvas.getContext('2d');
    const icons = [...document.querySelectorAll('.bookmark-icon')];
    icons.slice(0, 30).forEach((img, i) => {
      const ratio = img.naturalWidth / img.naturalHeight;
      const w = 374 * Math.min(1, ratio),
        h = 374 * Math.min(1, 1 / ratio);
      c.drawImage(img, (i % 6) * 384 + (384 - w) / 2, Math.floor(i / 6) * 384 + (384 - h) / 2, w, h);
    });
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await writeFile('public/art.png', Buffer.from(data, 'base64'));
}

export async function captureControls(page) {
  const shot = (name) => page.screenshot({ path: 'public/' + name + '.png' });
  await page.locator('#settings-btn').click();
  const names = page.locator('#show-card-names');
  const box = await names.boundingBox();
  const label = await page.locator('label[for=show-card-names]').boundingBox();
  const clip = { x: label.x - 8, y: box.y - 8, width: box.x - label.x + 36, height: 36 };
  for (const on of [true, false]) {
    await names.setChecked(on);
    await page.mouse.move(0, 0);
    await page.screenshot({ clip, path: 'public/labels-' + on + '.png' });
  }
  await page.locator('#settings-modal-close').click();
  await page.mouse.move(0, 0);
  await page.waitForSelector('.bookmark-card.hide-title');
  await shot('unnamed');
  await page.locator('#settings-btn').click();
  await names.check();
  await page.locator('#settings-modal-close').click();
  await page.setViewportSize({ width: 1600, height: 940 });
  await page.addStyleTag({ content: 'footer {visibility:hidden}' });
  await mkdir('public/size', { recursive: true });
  await page.locator('#size-handle').hover();
  await page.mouse.down();
  for (let i = 0; i <= lastSample; i++) {
    const current = sizeAt(i),
      prev = sizeAt(Math.max(0, i - 1));
    await page.mouse.move(prev.left + current.x, 40 + current.y);
    const handle = await page.locator('#size-handle').boundingBox();
    assert.ok(
      Math.abs(handle.x + 8 - current.left - current.x) < 1.5 &&
        Math.abs(handle.y + 8 - current.y - 40) < 1.5,
      'Unexpected controller position at sample ' + i + ' ' + JSON.stringify({ handle, current }),
    );
    const lastRow = await page.locator('.bookmark-card:visible').last().boundingBox();
    assert.ok(lastRow.y + lastRow.height < 920, 'Last row clipped at sample ' + i);
    await page.screenshot({ path: 'public/size/' + i + '.png', scale: 'css' });
  }
  await page.mouse.up();
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.mouse.move(0, 0);
  await shot('solid');
  await page.locator('#wireframe-btn').click();
  await page.mouse.move(0, 0);
  assert.ok(await page.locator('html[data-wireframe]').count());
  await shot('wire');
  await page.locator('#wireframe-btn').click();
}
