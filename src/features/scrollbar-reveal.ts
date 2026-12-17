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

export function initScrollbarReveal(): void {
  const root = document.documentElement;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  let dragging = false;

  const setRevealed = (revealed: boolean): void => {
    root.classList.toggle(REVEALED_CLASS, revealed);
  };

  const syncAutohide = (): void => {
    root.classList.toggle(AUTOHIDE_CLASS, finePointer.matches);
  };

  document.addEventListener('mousemove', (event) => {
    if (dragging) return;
    setRevealed(isInScrollbarRevealZone(event.clientX, root.clientWidth));
  }, { passive: true });

  // Keep the thumb visible while it is being dragged, even if the pointer drifts away.
  document.addEventListener('mousedown', (event) => {
    if (event.button === 0 && root.classList.contains(REVEALED_CLASS)) dragging = true;
  });
  window.addEventListener('mouseup', (event) => {
    if (!dragging) return;
    dragging = false;
    setRevealed(isInScrollbarRevealZone(event.clientX, root.clientWidth));
  });

  // Hide when the pointer leaves the window (relatedTarget is null outside the document).
  document.addEventListener('mouseout', (event) => {
    if (!event.relatedTarget && !dragging) setRevealed(false);
  });

  syncAutohide();
  finePointer.addEventListener('change', syncAutohide);
}
