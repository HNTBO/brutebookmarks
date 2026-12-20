import { nameRow, savedCard } from './src/detail-crops.ts';
import { poses, group, rowCounts, toolbarWidth, padLeft } from './src/size-path.ts';
import assert from 'node:assert/strict';

export async function captureControls(page) {
  const source = await page.locator('.bookmark-card:visible').evaluateAll((cards) =>
    cards.map((card) => {
      const { x, y, width } = card.getBoundingClientRect();
      return { x, y, width, add: card.classList.contains('add-bookmark') };
    }),
  );
  for (const [row, count] of rowCounts.entries()) {
    for (let i = 0; i <= count; i++) {
      const card = source.shift();
      assert.ok(
        card &&
          card.add === (i === count) &&
          Math.abs(card.x - (40 + i * (group.edge + group.gap))) < 0.08 &&
          Math.abs(card.y - (248 + row * (group.edge + 132))) < 0.08 &&
          Math.abs(card.width - group.edge) < 0.08,
        'Unexpected grouped card crop at row ' + row + ', column ' + i,
      );
    }
  }
  assert.equal(source.length, 0);
  const shot = (name) => page.screenshot({ path: 'public/' + name + '.png' });
  await page.setViewportSize({ width: 1600, height: 940 });
  await page.addStyleTag({ content: 'footer {visibility:hidden}' });
  // Check the actual CSS grid and 2D handle at each stop of the film's
  // continuous drag. All the moving artwork comes from the grouped plate.
  const padX = (pose) => 800 + pose.width / 2 - toolbarWidth + padLeft;
  await page.locator('#size-handle').hover();
  await page.mouse.down();
  let prev = poses[0];
  for (const pose of poses) {
    await page.mouse.move(padX(prev) + pose.x, 40 + pose.y);
    const handle = await page.locator('#size-handle').boundingBox();
    assert.ok(
      Math.abs(handle.x + 8 - padX(pose) - pose.x) < 1.5 && Math.abs(handle.y + 8 - 40 - pose.y) < 1.5,
      'Unexpected controller position at ' + pose.t + 's ' + JSON.stringify({ handle, pose }),
    );
    const cards = page.locator('.bookmark-card:visible');
    const first = await cards.first().boundingBox();
    const last = await cards.last().boundingBox();
    assert.ok(
      Math.abs(first.width - pose.edge) < 0.06 && Math.abs(first.x - (800 - pose.width / 2)) < 0.06,
      'Grid changed at ' + pose.t + 's',
    );
    assert.ok(last.y + last.height < 920, 'Last row clipped at ' + pose.t + 's');
    prev = pose;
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

// Capture just the areas used in the two closest shots. The Orbit Type
// page has the same first row as the unmodified grouped view.
export async function captureDetails(page) {
  const shot = (name, clip) => page.screenshot({ path: 'public/' + name + '.png', clip });
  const orbit = page.locator('.bookmark-card[data-bookmark-id="orbit"]');
  const boxAtRest = await orbit.boundingBox();
  assert.ok(Math.abs(boxAtRest.x - 1145.6) < 1 && Math.abs(boxAtRest.y - 496.2) < 1);
  await shot('orbit-print', savedCard);
  await orbit.hover();
  await shot('orbit-hover', savedCard);
  await page.mouse.move(0, 0);
  await shot('row-named', nameRow);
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
  await shot('row-unnamed', nameRow);
}
