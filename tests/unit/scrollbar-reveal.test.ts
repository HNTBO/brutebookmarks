import { describe, expect, it } from 'vitest';
import { isInScrollbarRevealZone, SCROLLBAR_REVEAL_MARGIN } from '../../src/features/scrollbar-reveal';

describe('isInScrollbarRevealZone', () => {
  it('reveals over the scrollbar itself', () => {
    expect(isInScrollbarRevealZone(1275, 1272)).toBe(true);
  });

  it('reveals within the margin left of the scrollbar', () => {
    expect(isInScrollbarRevealZone(1272 - SCROLLBAR_REVEAL_MARGIN, 1272)).toBe(true);
  });

  it('stays hidden over the page content', () => {
    expect(isInScrollbarRevealZone(1272 - SCROLLBAR_REVEAL_MARGIN - 1, 1272)).toBe(false);
    expect(isInScrollbarRevealZone(640, 1272)).toBe(false);
  });
});
