import { DRAG_THRESHOLD } from './interaction-constants';

interface DragTrackingOptions {
  element: HTMLElement;
  /** Called once when the pointer moves past the threshold. */
  onThresholdExceeded: (e: PointerEvent) => void;
}

export function attachDragTracking({
  element,
  onThresholdExceeded,
}: DragTrackingOptions): void {
  let startX = 0;
  let startY = 0;
  let tracking = false;

  element.style.touchAction = 'none';

  element.addEventListener('dragstart', (e) => e.preventDefault());

  element.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary) return;
    startX = e.clientX;
    startY = e.clientY;
    tracking = true;
    try { element.setPointerCapture(e.pointerId); } catch { /* ignored */ }
  });

  element.addEventListener('pointermove', (e: PointerEvent) => {
    if (!tracking || !e.isPrimary) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.sqrt(dx * dx + dy * dy) > DRAG_THRESHOLD) {
      tracking = false;
      onThresholdExceeded(e);
    }
  });

  element.addEventListener('pointerup', () => { tracking = false; });
  element.addEventListener('pointercancel', () => { tracking = false; });

  element.addEventListener('touchmove', (e: TouchEvent) => {
    if (tracking) e.preventDefault();
  }, { passive: false });
}
