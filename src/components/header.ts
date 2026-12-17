import { getCardSize, getPageWidth, updateCardSize, updatePageWidth, previewCardSize, previewPageWidth } from '../features/preferences';
import { pushUndo, isUndoing } from '../features/undo';

export function initSizeController(): void {
  const controller = document.getElementById('size-controller')!;
  const handle = document.getElementById('size-handle')!;
  let isDragging = false;
  let pointerId: number | null = null;
  let dragStartCardSize: number | undefined;
  let dragStartPageWidth: number | undefined;
  // During a drag, the latest pointer position, applied at most once per
  // frame instead of on every pointermove (#59).
  let pendingPointer: { x: number; y: number } | null = null;
  let frame: number | null = null;

  function updateHandlePosition(): void {
    const rect = controller.getBoundingClientRect();
    const handleRadius = 8;
    // X = page width (left=narrow 50%, right=wide 100%)
    const xPercent = ((getPageWidth() - 50) / 50) * 100;
    // Y = card size (top=small 60, bottom=big 120)
    const yPercent = ((getCardSize() - 60) / 60) * 100;

    const xPos = handleRadius + (xPercent / 100) * (rect.width - handleRadius * 2);
    const yPos = handleRadius + (yPercent / 100) * (rect.height - handleRadius * 2);

    handle.style.left = `${xPos}px`;
    handle.style.top = `${yPos}px`;
    syncHandleValue();
  }

  // Keyboard and screen reader access: the handle is a slider whose arrows
  // move both axes (Up/Down card size, Left/Right page width).
  handle.tabIndex = 0;
  handle.setAttribute('role', 'slider');
  handle.setAttribute('aria-label', 'Card size and page width');
  handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-valuemin', '60');
  handle.setAttribute('aria-valuemax', '120');
  handle.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown ArrowLeft ArrowRight');
  handle.title = 'Card size and page width. Use the arrow keys: Up and Down for card size, Left and Right for page width.';

  function syncHandleValue(): void {
    handle.setAttribute('aria-valuenow', String(getCardSize()));
    handle.setAttribute('aria-valuetext', `Card size ${getCardSize()}, page width ${getPageWidth()}%`);
  }

  const KEY_STEP = 5;
  handle.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? 1 : KEY_STEP;
    const oldCS = getCardSize();
    const oldPW = getPageWidth();
    let newCS = oldCS;
    let newPW = oldPW;
    if (e.key === 'ArrowUp') newCS = oldCS - step;
    else if (e.key === 'ArrowDown') newCS = oldCS + step;
    else if (e.key === 'ArrowLeft') newPW = oldPW - step;
    else if (e.key === 'ArrowRight') newPW = oldPW + step;
    else if (e.key === 'Home') newCS = 60;
    else if (e.key === 'End') newCS = 120;
    else return;
    e.preventDefault();
    newCS = Math.max(60, Math.min(120, newCS));
    newPW = Math.max(50, Math.min(100, newPW));
    if (newCS === oldCS && newPW === oldPW) return;
    updateCardSize(newCS);
    updatePageWidth(newPW);
    updateHandlePosition();
    if (!isUndoing()) {
      pushUndo({
        undo: () => { updateCardSize(oldCS); updatePageWidth(oldPW); updateHandlePosition(); },
        redo: () => { updateCardSize(newCS); updatePageWidth(newPW); updateHandlePosition(); },
      });
    }
  });

  function applyFromPointer(clientX: number, clientY: number, save = true): { pageWidth: number; cardSize: number } {
    const rect = controller.getBoundingClientRect();
    const handleRadius = 8;
    const innerWidth = rect.width - handleRadius * 2;
    const innerHeight = rect.height - handleRadius * 2;
    let xPercent = ((clientX - rect.left - handleRadius) / innerWidth) * 100;
    let yPercent = ((clientY - rect.top - handleRadius) / innerHeight) * 100;

    xPercent = Math.max(0, Math.min(100, xPercent));
    yPercent = Math.max(0, Math.min(100, yPercent));

    const newPageWidth = Math.round(50 + (xPercent / 100) * 50);
    const newCardSize = Math.round(60 + (yPercent / 100) * 60);

    if (save) {
      updateCardSize(newCardSize);
      updatePageWidth(newPageWidth);
    } else {
      previewCardSize(newCardSize);
      previewPageWidth(newPageWidth);
    }
    updateHandlePosition();
    return { pageWidth: newPageWidth, cardSize: newCardSize };
  }

  function applyPendingPointer(): void {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    if (!pendingPointer) return;
    const { x, y } = pendingPointer;
    pendingPointer = null;
    applyFromPointer(x, y, false);
  }

  // --- Pointer-based drag (handles mouse, touch, and pen) ---

  function onPointerMove(e: PointerEvent): void {
    if (!isDragging || !e.isPrimary) return;
    e.preventDefault();
    pendingPointer = { x: e.clientX, y: e.clientY };
    if (frame === null) frame = requestAnimationFrame(applyPendingPointer);
  }

  function onPointerUp(e: PointerEvent): void {
    if (!isDragging || !e.isPrimary) return;
    finishDrag();
  }

  function onTouchMove(e: TouchEvent): void {
    if (isDragging) e.preventDefault();
  }

  function finishDrag(): void {
    try {
      saveDraggedSize();
    } finally {
      endDrag();
    }
  }

  function saveDraggedSize(): void {
    if (!isDragging) return;
    applyPendingPointer();
    if (dragStartCardSize === undefined || dragStartPageWidth === undefined) return;
    const endCS = getCardSize();
    const endPW = getPageWidth();
    if (endCS === dragStartCardSize && endPW === dragStartPageWidth) return;
    const oldCS = dragStartCardSize;
    const oldPW = dragStartPageWidth;
    pushUndo({
      undo: () => { updateCardSize(oldCS); updatePageWidth(oldPW); updateHandlePosition(); },
      redo: () => { updateCardSize(endCS); updatePageWidth(endPW); updateHandlePosition(); },
    });
    // The drag only previewed sizes; save the final ones once.
    updateCardSize(endCS);
    updatePageWidth(endPW);
  }

  /** Always runs, even if saving failed, so the drag never stays active. */
  function endDrag(): void {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    pendingPointer = null;
    isDragging = false;
    handle.classList.remove('dragging');
    dragStartCardSize = undefined;
    dragStartPageWidth = undefined;

    // Release pointer capture
    if (pointerId !== null) {
      try { handle.releasePointerCapture(pointerId); } catch { /* ignored */ }
      pointerId = null;
    }

    // Remove document-level listeners (only active during drag)
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerup', onPointerUp);
    document.removeEventListener('pointercancel', onPointerUp);
    document.removeEventListener('touchmove', onTouchMove);
  }

  handle.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();

    isDragging = true;
    pointerId = e.pointerId;
    handle.classList.add('dragging');
    dragStartCardSize = getCardSize();
    dragStartPageWidth = getPageWidth();

    // Capture pointer for reliable tracking outside the handle
    try { handle.setPointerCapture(e.pointerId); } catch { /* ignored */ }

    // Document-level listeners — added per drag, removed on finish
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerUp);
    // Non-passive touchmove prevents browser scroll during drag
    document.addEventListener('touchmove', onTouchMove, { passive: false });
  });

  // Click on controller background (not the handle) — jump to position
  controller.addEventListener('click', (e) => {
    if (e.target === handle) return;
    const oldCS = getCardSize();
    const oldPW = getPageWidth();

    applyFromPointer(e.clientX, e.clientY);

    const newCS = getCardSize();
    const newPW = getPageWidth();
    if (!isUndoing() && (newCS !== oldCS || newPW !== oldPW)) {
      pushUndo({
        undo: () => { updateCardSize(oldCS); updatePageWidth(oldPW); updateHandlePosition(); },
        redo: () => { updateCardSize(newCS); updatePageWidth(newPW); updateHandlePosition(); },
      });
    }
  });

  updateHandlePosition();

  // Expose for external callers (e.g. randomizeXY easter egg)
  (window as any).__refreshSizeHandle = updateHandlePosition;
}
