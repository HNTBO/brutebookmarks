import { describe, it, expect } from 'vitest';

import { computeMidpoint } from '../../src/features/drag-drop';

describe('computeMidpoint', () => {
  it('insert at start of empty array returns 0.5 (midpoint of 0 and 1)', () => {
    expect(computeMidpoint([], 0)).toBe(0.5);
  });

  it('insert at start of non-empty array returns midpoint between 0 and first order', () => {
    const bookmarks = [{ order: 2 }, { order: 4 }, { order: 6 }];
    expect(computeMidpoint(bookmarks, 0)).toBe(1);
  });

  it('insert at end returns midpoint between last order and last+1', () => {
    const bookmarks = [{ order: 2 }, { order: 4 }, { order: 6 }];
    expect(computeMidpoint(bookmarks, 3)).toBe(6.5);
  });

  it('insert between two items returns midpoint of their orders', () => {
    const bookmarks = [{ order: 2 }, { order: 8 }];
    expect(computeMidpoint(bookmarks, 1)).toBe(5);
  });

  it('items with undefined order use index as fallback', () => {
    const bookmarks = [{}, {}, {}] as { order?: number }[];
    expect(computeMidpoint(bookmarks, 1)).toBe(0.5);
  });

  it('handles single-item array with insert at start', () => {
    const bookmarks = [{ order: 5 }];
    expect(computeMidpoint(bookmarks, 0)).toBe(2.5);
  });

  it('handles single-item array with insert at end', () => {
    const bookmarks = [{ order: 5 }];
    expect(computeMidpoint(bookmarks, 1)).toBe(5.5);
  });

  it('produces values that maintain correct relative ordering', () => {
    // Simulate successive insertions — each midpoint should land between its neighbors
    const bookmarks = [{ order: 0 }, { order: 10 }];
    const mid = computeMidpoint(bookmarks, 1);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(10);

    // Insert between 0 and mid
    const bookmarksAfter = [{ order: 0 }, { order: mid }, { order: 10 }];
    const mid2 = computeMidpoint(bookmarksAfter, 1);
    expect(mid2).toBeGreaterThan(0);
    expect(mid2).toBeLessThan(mid);
  });
});
