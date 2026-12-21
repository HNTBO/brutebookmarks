import type { AppMode } from '../data/local-storage';
import { getFoundingMemberStats } from '../data/founding-stats';
import { registerModal } from '../utils/modal-manager';
import { renderWelcomeWall } from './welcome-wall';

let _resolve: ((mode: AppMode) => void) | null = null;

export function showWelcomeGate(): Promise<AppMode> {
  const gate = document.getElementById('welcome-gate');
  if (!gate) return Promise.resolve('local');

  renderWelcomeWall();

  // The manager moves focus into the gate and keeps Tab inside it. It has no
  // close function: Escape must not skip the choice.
  registerModal('welcome-gate', null);
  gate.classList.add('active');
  // No text field here, so start on the first choice rather than the dialog.
  queueMicrotask(() => document.getElementById('gate-local-btn')?.focus());

  // Fetch founding member count in the background
  getFoundingMemberStats().then((stats) => {
    const el = document.getElementById('gate-founding-count');
    if (el && stats.count > 0) el.textContent = `${stats.count} / ${stats.cap} claimed`;
  });

  return new Promise<AppMode>((resolve) => {
    _resolve = resolve;

    document.getElementById('gate-local-btn')!.addEventListener('click', () => {
      resolve('local');
      _resolve = null;
    }, { once: true });

    document.getElementById('gate-sync-btn')!.addEventListener('click', () => {
      resolve('sync');
      _resolve = null;
    }, { once: true });
  });
}

export function hideWelcomeGate(): void {
  const gate = document.getElementById('welcome-gate');
  if (gate) gate.classList.remove('active');
}
