/**
 * Describe an element well enough to find its replacement after the DOM is
 * rebuilt (renderCategories replaces every card on each data change).
 */
export function focusKey(el: Element | null): string | null {
  if (!el || el === document.body || !(el instanceof HTMLElement)) return null;
  if (el.id) return `#${CSS.escape(el.id)}`;
  const parts = [el.tagName.toLowerCase()];
  const firstClass = el.classList[0];
  if (firstClass) parts.push(`.${CSS.escape(firstClass)}`);
  let hasData = false;
  for (const { name, value } of Array.from(el.attributes)) {
    if (!name.startsWith('data-') || name === 'data-drag-state') continue;
    parts.push(`[${name}="${CSS.escape(value)}"]`);
    hasData = true;
  }
  // Without an ID or data attributes the match would be ambiguous.
  return hasData ? parts.join('') : null;
}

/** Focus the element matching a key, if it exists and can take focus. */
export function restoreFocus(key: string | null, root: ParentNode = document): boolean {
  if (!key) return false;
  let target: HTMLElement | null = null;
  try {
    target = root.querySelector<HTMLElement>(key);
  } catch {
    return false;
  }
  if (!target || !target.isConnected) return false;
  target.focus({ preventScroll: true });
  return document.activeElement === target;
}
