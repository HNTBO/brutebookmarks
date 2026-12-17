import { getConvexClient } from '../data/convex-client';
import { styledAlert } from '../components/modals/confirm-modal';
import { errorMessage } from './announce';

/**
 * Run a save from a form button with feedback (#53): the button is disabled
 * and reads "Saving…" while it runs (so a second click can't queue a
 * duplicate), says when it is waiting for the connection, and a failure is
 * shown instead of only reaching the console. Resolves true on success.
 */
export async function runSave(button: HTMLButtonElement | null, what: string, task: () => Promise<void>): Promise<boolean> {
  if (button?.disabled) return false;
  const label = button?.textContent ?? '';
  if (button) {
    button.disabled = true;
    button.textContent = 'Saving…';
  }
  // Convex keeps a mutation queued while the connection is down; say so.
  const slow = setTimeout(() => {
    const client = getConvexClient();
    const offline = !navigator.onLine || (client !== null && !client.connectionState().isWebSocketConnected);
    if (button && offline) button.textContent = 'Waiting for connection…';
  }, 1500);
  try {
    await task();
    return true;
  } catch (err) {
    console.error(`[Save] Couldn't ${what}:`, err);
    await styledAlert(`Couldn't ${what}: ${errorMessage(err)}`, 'Not saved');
    return false;
  } finally {
    clearTimeout(slow);
    if (button) {
      button.disabled = false;
      button.textContent = label;
    }
  }
}
