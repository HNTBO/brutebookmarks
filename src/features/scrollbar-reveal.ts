/**
 * Page scrollbar that appears only while the pointer hovers the right edge.
 *
 * On mouse-driven devices the browser's page scrollbar is hidden and replaced
 * by a thin overlay thumb drawn by the page. Chromium does not reliably repaint
 * its own page scrollbar when only the scrollbar style changes, so a native
 * thumb could stay visible after the pointer left. An element we draw
 * ourselves shows and hides immediately.
 *
 * After the pointer leaves, the bar stays for SCROLLBAR_HIDE_DELAY_MS so it
 * doesn't flicker when the cursor moves around the edge of the reveal zone.
 *
 * Touch devices keep their native auto-hiding scrollbars. Without this script
 * the native scrollbar stays visible.
 */

/** Width of the overlay scrollbar, in CSS pixels (matches the native ::-webkit-scrollbar width). */
export const SCROLLBAR_WIDTH = 8;

/** Extra hover width, in CSS pixels, left of the scrollbar that also reveals it. */
export const SCROLLBAR_REVEAL_MARGIN = 12;

/** How long the bar stays after the pointer leaves the reveal zone. */
export const SCROLLBAR_HIDE_DELAY_MS = 2000;

/** Smallest thumb height, so very long pages keep a grabbable thumb. */
export const MIN_THUMB_SIZE = 24;

const AUTOHIDE_CLASS = 'scrollbar-autohide';
const REVEALED_CLASS = 'scrollbar-revealed';

/** Whether a pointer at `clientX` is over the scrollbar or just left of it. */
export function isInScrollbarRevealZone(clientX: number, viewportWidth: number, margin = SCROLLBAR_REVEAL_MARGIN): boolean {
  return clientX >= viewportWidth - SCROLLBAR_WIDTH - margin && clientX < viewportWidth;
}

export interface ThumbGeometry {
  /** Thumb height in CSS pixels. */
  size: number;
  /** Distance from the top of the viewport to the top of the thumb. */
  offset: number;
}

/** Thumb size and position for the page, or null when the page does not scroll. */
export function thumbGeometry(viewportHeight: number, scrollHeight: number, scrollTop: number, minSize = MIN_THUMB_SIZE): ThumbGeometry | null {
  const scrollRange = scrollHeight - viewportHeight;
  if (viewportHeight <= 0 || scrollRange < 1) return null;
  const size = Math.min(viewportHeight, Math.max(minSize, (viewportHeight * viewportHeight) / scrollHeight));
  const progress = Math.min(1, Math.max(0, scrollTop / scrollRange));
  return { size, offset: progress * (viewportHeight - size) };
}

/** Page scroll distance for a thumb drag of `deltaY` pixels. */
export function scrollForThumbDrag(deltaY: number, viewportHeight: number, scrollHeight: number, thumbSize: number): number {
  const track = viewportHeight - thumbSize;
  return track > 0 ? (deltaY * (scrollHeight - viewportHeight)) / track : 0;
}

export function initScrollbarReveal(): void {
  const root = document.documentElement;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

  const bar = document.createElement('div');
  bar.className = 'page-scrollbar';
  bar.setAttribute('aria-hidden', 'true');
  const thumb = document.createElement('div');
  thumb.className = 'page-scrollbar-thumb';
  bar.appendChild(thumb);
  document.body.appendChild(bar);

  let geometry: ThumbGeometry | null = null;
  let drag: { pointerId: number; startY: number; startScroll: number } | null = null;

  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  const cancelHide = (): void => {
    clearTimeout(hideTimer);
    hideTimer = undefined;
  };

  const hideNow = (): void => {
    cancelHide();
    root.classList.remove(REVEALED_CLASS);
  };

  /** Show at once; hide only after the delay, and cancel the hide if the pointer comes back. */
  const setRevealed = (revealed: boolean): void => {
    if (revealed) {
      cancelHide();
      root.classList.add(REVEALED_CLASS);
    } else if (hideTimer === undefined && root.classList.contains(REVEALED_CLASS)) {
      // Not restarted by later moves, so the bar still hides while the pointer roams the page.
      hideTimer = setTimeout(hideNow, SCROLLBAR_HIDE_DELAY_MS);
    }
  };

  /** Reveal state for a pointer at this position; anything outside the window hides it. */
  const revealFor = (event: MouseEvent): boolean =>
    event.clientY >= 0 && event.clientY < window.innerHeight
    && isInScrollbarRevealZone(event.clientX, window.innerWidth);

  const layout = (): void => {
    geometry = thumbGeometry(window.innerHeight, root.scrollHeight, window.scrollY);
    bar.hidden = geometry === null;
    if (!geometry) return;
    thumb.style.height = `${geometry.size}px`;
    thumb.style.transform = `translateY(${geometry.offset}px)`;
  };

  const scrollPageTo = (top: number): void => {
    // `html` uses smooth scrolling; a drag must follow the pointer exactly.
    window.scrollTo({ top, behavior: 'instant' });
  };

  thumb.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !geometry) return;
    event.preventDefault();
    thumb.setPointerCapture(event.pointerId);
    drag = { pointerId: event.pointerId, startY: event.clientY, startScroll: window.scrollY };
    root.classList.add('page-scrollbar-dragging');
    setRevealed(true);
  });
  thumb.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointerId || !geometry) return;
    scrollPageTo(drag.startScroll + scrollForThumbDrag(event.clientY - drag.startY, window.innerHeight, root.scrollHeight, geometry.size));
  });
  const endDrag = (event: PointerEvent): void => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag = null;
    root.classList.remove('page-scrollbar-dragging');
    setRevealed(revealFor(event));
  };
  /** Abandon a drag whose release may never arrive (app switch, lost mouseup). */
  const cancelDrag = (): void => {
    if (!drag) return;
    const { pointerId } = drag;
    drag = null;
    root.classList.remove('page-scrollbar-dragging');
    if (thumb.hasPointerCapture(pointerId)) thumb.releasePointerCapture(pointerId);
  };
  thumb.addEventListener('pointerup', endDrag);
  thumb.addEventListener('pointercancel', endDrag);
  thumb.addEventListener('lostpointercapture', endDrag);

  // A click on the track pages up or down, like the native scrollbar.
  bar.addEventListener('pointerdown', (event) => {
    if (event.target !== bar || event.button !== 0 || !geometry) return;
    event.preventDefault();
    const page = Math.max(1, window.innerHeight - 40);
    scrollPageTo(window.scrollY + (event.clientY < geometry.offset ? -page : page));
  });

  document.addEventListener('mousemove', (event) => {
    // A move with no button held means the drag's release never reached the page.
    if (drag && (event.buttons & 1) === 0) cancelDrag();
    if (drag) return;
    setRevealed(revealFor(event));
  }, { passive: true });

  // Hide when the pointer leaves the window (relatedTarget is null outside the document).
  document.addEventListener('mouseout', (event) => {
    if (!event.relatedTarget && !drag) setRevealed(false);
  });
  window.addEventListener('blur', () => {
    // Switching to another app ends any drag; nothing to flicker, so hide straight away.
    cancelDrag();
    hideNow();
  });

  const syncAutohide = (): void => {
    root.classList.toggle(AUTOHIDE_CLASS, finePointer.matches);
    if (!finePointer.matches) {
      cancelDrag();
      hideNow();
    }
    layout();
  };

  window.addEventListener('scroll', layout, { passive: true });
  window.addEventListener('resize', layout);
  new ResizeObserver(layout).observe(document.body);

  syncAutohide();
  finePointer.addEventListener('change', syncAutohide);
}
