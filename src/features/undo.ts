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
    // Run every member even if one fails (its bookmark was deleted on another
    // device, say), so one gone item doesn't leave the rest half-undone.
    const items = direction === 'undo' ? [...item.entries].reverse() : item.entries;
    let failed = 0;
    let firstError: unknown;
    const run = async () => {
      for (const entry of items) {
        try {
          await (direction === 'undo' ? entry.undo() : entry.redo());
        } catch (err) {
          failed++;
          firstError ??= err;
        }
      }
    };
    await (item.wrap ? item.wrap(run) : run());
    if (failed) {
      const reason = firstError instanceof Error ? firstError.message : String(firstError);
      throw new Error(`${failed} of ${items.length} changes could not be ${direction === 'undo' ? 'undone' : 'redone'} (${reason})`);
    }
  } else {
    await (direction === 'undo' ? item.undo() : item.redo());
  }
}

// Undo and redo run one at a time: holding Ctrl+Z repeats the key faster
// than store calls finish, and overlapping runs corrupted both stacks.
let _queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = _queue.then(task, task);
  _queue = run.catch(() => undefined);
  return run;
}

// Bumped by clearUndoHistory(): a step still running from before the clear
// must not put its entry back into the new, empty history.
let _generation = 0;

async function step(from: StackItem[], to: StackItem[], direction: 'undo' | 'redo'): Promise<boolean> {
  const item = from.pop();
  if (!item) return false;
  const generation = _generation;
  _isUndoing = true;
  _forgetReplay = false;
  try {
    await executeItem(item, direction);
    if (_forgetReplay) redoStack.length = 0;
    else if (generation === _generation) to.push(item);
  } catch (err) {
    // The entry refers to something that no longer exists (deleted on
    // another device, say). Drop it so the rest of the history still works.
    throw err;
  } finally {
    _isUndoing = false;
  }
  _afterUndoRedo?.();
  return true;
}

/** Undo the latest change. Resolves false when there was nothing to undo. */
export function undo(): Promise<boolean> {
  return enqueue(() => step(undoStack, redoStack, 'undo'));
}

/** Redo the latest undone change. Resolves false when there was nothing to redo. */
export function redo(): Promise<boolean> {
  return enqueue(() => step(redoStack, undoStack, 'redo'));
}

/**
 * Forget all undo and redo steps: after erasing everything, and when the
 * library changes hands (sign-out, account switch, moving to or from local
 * mode), where replaying an older step could bring one owner's bookmarks
 * into the other's library.
 */
export function clearUndoHistory(): void {
  _generation++;
  undoStack.length = 0;
  redoStack.length = 0;
  // An open group (a bulk action still running) ends with nothing to keep.
  if (_groupEntries) _groupEntries = [];
}
