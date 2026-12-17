/**
 * Page scrollbar that appears only while the pointer hovers the right edge.
 *
 * The scrollbar keeps its width (no layout shift); only its thumb is hidden.
 * Applies to mouse-driven devices only, so touch devices keep their native
 * overlay scrollbars. Without this script the scrollbar stays visible.
 */

/** Extra hover width, in CSS pixels, left of the scrollbar that also reveals it. */
export const SCROLLBAR_REVEAL_MARGIN = 12;

const AUTOHIDE_CLASS = 'scrollbar-autohide';
const REVEALED_CLASS = 'scrollbar-revealed';

/** Whether a pointer at `clientX` is over the page scrollbar or just left of it. */
export function isInScrollbarRevealZone(clientX: number, contentWidth: number, margin = SCROLLBAR_REVEAL_MARGIN): boolean {
  return clientX >= contentWidth - margin;
}

/** Whether a pointer at `clientX` is on the page scrollbar itself, not the page beside it. */
export function isOnScrollbar(clientX: number, contentWidth: number, viewportWidth: number): boolean {
  return clientX >= contentWidth && clientX < viewportWidth;
}

export function initScrollbarReveal(): void {
  const root = document.documentElement;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  let dragging = false;

  const setRevealed = (revealed: boolean): void => {
    root.classList.toggle(REVEALED_CLASS, revealed);
  };

  /** Reveal state for a pointer at this position; anything outside the window hides it. */
  const revealFor = (event: MouseEvent): boolean =>
    event.clientX >= 0 && event.clientX < window.innerWidth
    && event.clientY >= 0 && event.clientY < window.innerHeight
    && isInScrollbarRevealZone(event.clientX, root.clientWidth);

  const endDrag = (revealed: boolean): void => {
    dragging = false;
    setRevealed(revealed);
  };

  const syncAutohide = (): void => {
    root.classList.toggle(AUTOHIDE_CLASS, finePointer.matches);
  };

  document.addEventListener('mousemove', (event) => {
    // A move with no button held means the release never reached the page.
    if (dragging && (event.buttons & 1) === 0) dragging = false;
    if (dragging) return;
    setRevealed(revealFor(event));
  }, { passive: true });

  // Keep the thumb visible while it is being dragged, even if the pointer drifts away.
  // Only a press on the scrollbar itself starts a drag, not one on the page beside it.
  document.addEventListener('mousedown', (event) => {
    if (event.button === 0 && isOnScrollbar(event.clientX, root.clientWidth, window.innerWidth)) {
      dragging = true;
      setRevealed(true);
    }
  });
  window.addEventListener('mouseup', (event) => {
    if (dragging && event.button === 0) endDrag(revealFor(event));
  });
  window.addEventListener('blur', () => endDrag(false));

  // Hide when the pointer leaves the window (relatedTarget is null outside the document).
  document.addEventListener('mouseout', (event) => {
    if (!event.relatedTarget && !dragging) setRevealed(false);
  });

  syncAutohide();
  finePointer.addEventListener('change', syncAutohide);
}
