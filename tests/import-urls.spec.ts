import { test, expect } from './fixtures/browser';
import { selectBackup } from './fixtures/import';

// parseNetscapeHTML needs a real DOMParser, so it is checked in the browser.
test('browser HTML exports keep only web links and report what was skipped or shortened', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('appMode', 'local'); localStorage.setItem('speedDialData', '[]'); });
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { parseNetscapeHTML } = await import('/src/utils/bookmark-parsers.ts');
    const longTitle = 'T'.repeat(600);
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p>
      <DT><H3>Folder</H3><DL><p>
        <DT><A HREF="https://ok.example/">Ok</A>
        <DT><A HREF=" javascript:alert(1)">Spaced script</A>
        <DT><A HREF="java&#9;script:alert(1)">Tabbed script</A>
        <DT><A HREF="data:text/html,hi">Data</A>
        <DT><A HREF="vbscript:x">VB</A>
        <DT><A HREF="mailto:a@b.example">Mail</A>
        <DT><A HREF="chrome-extension://id/p.html">Ext</A>
        <DT><A HREF="https://long.example/">${longTitle}</A>
      </DL><p>
    </DL>`;
    const parsed = parseNetscapeHTML(html);
    return {
      urls: parsed.categories.flatMap((c) => c.bookmarks.map((b) => b.url)),
      titleLength: parsed.categories[0].bookmarks[1].title.length,
      skipped: parsed.skipped,
      truncated: parsed.truncated,
    };
  });
  expect(result).toEqual({ urls: ['https://ok.example/', 'https://long.example/'], titleLength: 500, skipped: 6, truncated: 1 });
});

test('a stored non-web link does nothing when clicked', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('openBookmarksInNewTab', 'false');
    localStorage.setItem('speedDialData', JSON.stringify([{ id: 'c1', name: 'Old', bookmarks: [
      { id: 'b1', title: 'Script', url: 'javascript:document.title="ran"', iconPath: null },
    ] }]));
  });
  await page.goto('/');
  await page.locator('.bookmark-card[data-bookmark-id="b1"]').click();
  await page.waitForTimeout(300);
  expect(await page.title()).not.toBe('ran');
  expect(new URL(page.url()).pathname).toBe('/');
});

test('a backup with no usable links never offers Replace and leaves the library alone', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([{ id: 'c1', name: 'Keep', bookmarks: [
      { id: 'b1', title: 'Keep me', url: 'https://keep.example/', iconPath: null },
    ] }]));
  });
  await page.goto('/');
  await page.waitForSelector('.category');
  await selectBackup(page, [{ name: 'Junk', bookmarks: [
    { title: 'Ext', url: 'chrome-extension://id/x.html' }, { title: 'Mail', url: 'mailto:x@y.example' },
  ] }]);
  await expect(page.locator('#confirm-modal-message')).toContainText('No bookmarks to import.');
  await expect(page.locator('#confirm-modal-message')).toContainText('Skipped 2 links');
  await expect(page.getByRole('button', { name: 'Replace', exact: true })).toHaveCount(0);
  await page.locator('#confirm-modal-ok').click();
  const titles = await page.evaluate(() => JSON.parse(localStorage.getItem('speedDialData')!)
    .flatMap((c: { bookmarks: { title: string }[] }) => c.bookmarks.map((b) => b.title)));
  expect(titles).toEqual(['Keep me']);
});
