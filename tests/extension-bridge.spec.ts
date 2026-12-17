import { test, expect } from './fixtures/browser';

// With Quick Save and New Tab both installed, both content scripts answer
// the same pending-queue request; New Tab's queue is always empty (#50).
test('queued Quick Saves import even when the empty New Tab reply arrives first', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([{ id: 'c1', name: 'Reading', order: 1, bookmarks: [] }]));
    const save = { id: 'lqs-1', categoryId: 'c1', title: 'Queued', url: 'https://queued.example/', createdAt: 1 };
    window.addEventListener('message', (event) => {
      if (event.source !== window) return;
      const { type, requestId } = event.data ?? {};
      if (type === 'BB_EXT_LOCAL_DATA_REQUEST') {
        // New Tab answers at once with nothing, Quick Save a moment later.
        window.postMessage({ type: 'BB_EXT_LOCAL_DATA_RESULT', requestId, success: true, snapshot: null, pending: [] }, location.origin);
        setTimeout(() => window.postMessage({ type: 'BB_EXT_LOCAL_DATA_RESULT', requestId, success: true, snapshot: null, pending: [save] }, location.origin), 60);
      }
      if (type === 'BB_EXT_LOCAL_PENDING_REQUEST') {
        window.postMessage({ type: 'BB_EXT_LOCAL_PENDING_RESULT', requestId, success: true, saves: [] }, location.origin);
        setTimeout(() => window.postMessage({ type: 'BB_EXT_LOCAL_PENDING_RESULT', requestId, success: true, saves: [save] }, location.origin), 60);
      }
    });
  });
  await page.goto('/');
  await page.waitForSelector('.category');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('speedDialData')!)[0].bookmarks.map((b: { url: string }) => b.url)))
    .toEqual(['https://queued.example/']);
});
