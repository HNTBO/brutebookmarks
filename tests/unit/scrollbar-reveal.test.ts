import { describe, expect, it } from 'vitest';
import {
  isInScrollbarRevealZone,
  MIN_THUMB_SIZE,
  SCROLLBAR_REVEAL_MARGIN,
  SCROLLBAR_WIDTH,
  scrollForThumbDrag,
  thumbGeometry,
} from '../../src/features/scrollbar-reveal';

describe('isInScrollbarRevealZone', () => {
  const zoneStart = 1280 - SCROLLBAR_WIDTH - SCROLLBAR_REVEAL_MARGIN;

  it('reveals over the scrollbar and the margin beside it', () => {
    expect(isInScrollbarRevealZone(1279, 1280)).toBe(true);
    expect(isInScrollbarRevealZone(zoneStart, 1280)).toBe(true);
  });

  it('stays hidden over the page and outside the window', () => {
    expect(isInScrollbarRevealZone(zoneStart - 1, 1280)).toBe(false);
    expect(isInScrollbarRevealZone(640, 1280)).toBe(false);
    expect(isInScrollbarRevealZone(1280, 1280)).toBe(false);
  });
});

describe('thumbGeometry', () => {
  it('is null when the page does not scroll', () => {
    expect(thumbGeometry(800, 800, 0)).toBeNull();
    expect(thumbGeometry(800, 600, 0)).toBeNull();
  });

  it('sizes the thumb to the visible share of the page', () => {
    expect(thumbGeometry(500, 1000, 0)).toEqual({ size: 250, offset: 0 });
  });

  it('moves the thumb from the top to the bottom of the track', () => {
    expect(thumbGeometry(500, 1000, 250)).toEqual({ size: 250, offset: 125 });
    expect(thumbGeometry(500, 1000, 500)).toEqual({ size: 250, offset: 250 });
  });

  it('keeps a grabbable thumb on very long pages', () => {
    expect(thumbGeometry(500, 100000, 0)?.size).toBe(MIN_THUMB_SIZE);
  });

  it('clamps overscroll', () => {
    expect(thumbGeometry(500, 1000, -40)?.offset).toBe(0);
    expect(thumbGeometry(500, 1000, 900)?.offset).toBe(250);
  });
});

describe('scrollForThumbDrag', () => {
  it('maps thumb travel to page scroll', () => {
    // 250px track for 500px of scroll: each thumb pixel scrolls two page pixels.
    expect(scrollForThumbDrag(50, 500, 1000, 250)).toBe(100);
    expect(scrollForThumbDrag(-25, 500, 1000, 250)).toBe(-50);
  });

  it('does nothing when the thumb fills the track', () => {
    expect(scrollForThumbDrag(50, 500, 500, 500)).toBe(0);
  });
});
