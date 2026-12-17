interface UndoEntry {
  undo: () => Promise<void> | void;
  redo: () => Promise<void> | void;
}

interface UndoGroup {
  entries: UndoEntry[];
  /** Runs the whole replay inside a wrapper, such as one batched save. */
  wrap?: (run: () => Promise<void>) => Promise<void>;
}

type StackItem = UndoEntry | UndoGroup;

const undoStack: StackItem[] = [];
const redoStack: StackItem[] = [];
const MAX_STACK = 50;

let _isUndoing = false;
let _forgetReplay = false;
let _groupEntries: UndoEntry[] | null = null;
let _groupWrap: UndoGroup['wrap'];
let _afterUndoRedo: (() => void) | null = null;

export function pushUndo(entry: UndoEntry): void {
  if (_isUndoing) return;
  if (_groupEntries) {
    _groupEntries.push(entry);
    return;
  }
  undoStack.push(entry);
  if (undoStack.length > MAX_STACK) undoStack.shift();
  redoStack.length = 0;
}

export function beginGroup(wrap?: UndoGroup['wrap']): void {
  _groupEntries = [];
  _groupWrap = wrap;
}

export function endGroup(): void {
  if (!_groupEntries) return;
  if (_groupEntries.length > 0) {
    undoStack.push(_groupWrap ? { entries: _groupEntries, wrap: _groupWrap } : { entries: _groupEntries });
    if (undoStack.length > MAX_STACK) undoStack.shift();
    redoStack.length = 0;
  }
  _groupEntries = null;
  _groupWrap = undefined;
}

/**
 * Called during an undo or redo whose replay could not apply every change
 * (another tab changed some bookmarks). The step is then dropped instead of
 * moving to the other stack, and redo history is cleared, so it can never be
 * replayed over the other tab's work.
 */
export function forgetCurrentReplay(): void {
  if (_isUndoing) _forgetReplay = true;
}

/** Forget the entries collected so far in the open group (its changes were dropped). */
export function discardGroupEntries(): void {
  if (_groupEntries) _groupEntries.length = 0;
}

/**
 * Forget all undo and redo steps. Used when the library changes hands
 * (sign-out, account switch, moving to or from local mode): replaying an
 * older step could bring one owner's bookmarks into the other's library.
 */
export function clearUndoHistory(): void {
  undoStack.length = 0;
  redoStack.length = 0;
}

export function isUndoing(): boolean {
  return _isUndoing;
}

/**
 * Run a function as an undo group. All pushUndo() calls within fn()
 * are collected into a single group that undoes/redoes atomically.
 * Safe against exceptions (endGroup is always called via finally).
 * Nested calls are flattened — inner runInUndoGroup adds to the outer group.
 */
export async function runInUndoGroup(
  fn: () => Promise<void> | void,
  wrap?: UndoGroup['wrap'],
): Promise<void> {
  const isNested = _groupEntries !== null;
  if (!isNested) beginGroup(wrap);
  try {
    await fn();
  } finally {
    if (!isNested) endGroup();
  }
}

export function setAfterUndoRedoCallback(cb: () => void): void {
  _afterUndoRedo = cb;
}

async function executeItem(item: StackItem, direction: 'undo' | 'redo'): Promise<void> {
  if ('entries' in item) {
    const items = direction === 'undo' ? [...item.entries].reverse() : item.entries;
    const run = async () => {
      for (const entry of items) {
        await (direction === 'undo' ? entry.undo() : entry.redo());
      }
    };
    await (item.wrap ? item.wrap(run) : run());
  } else {
    await (direction === 'undo' ? item.undo() : item.redo());
  }
}

export async function undo(): Promise<void> {
  const item = undoStack.pop();
  if (!item) return;
  _isUndoing = true;
  _forgetReplay = false;
  try {
    await executeItem(item, 'undo');
    if (_forgetReplay) redoStack.length = 0;
    else redoStack.push(item);
  } catch (err) {
    // Restore item so it's not lost
    undoStack.push(item);
    throw err;
  } finally {
    _isUndoing = false;
  }
  _afterUndoRedo?.();
}

export async function redo(): Promise<void> {
  const item = redoStack.pop();
  if (!item) return;
  _isUndoing = true;
  _forgetReplay = false;
  try {
    await executeItem(item, 'redo');
    if (_forgetReplay) redoStack.length = 0;
    else undoStack.push(item);
  } catch (err) {
    // Restore item so it's not lost
    redoStack.push(item);
    throw err;
  } finally {
    _isUndoing = false;
  }
  _afterUndoRedo?.();
}
