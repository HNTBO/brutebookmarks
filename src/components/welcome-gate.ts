import type { AppMode } from '../data/local-storage';
import { getFoundingMemberStats } from '../data/founding-stats';
import { registerModal } from '../utils/modal-manager';
import { renderWelcomeWall } from './welcome-wall';

export function showWelcomeGate(): Promise<AppMode> {
  const gate = document.getElementById('welcome-gate')!;

  renderWelcomeWall(gate);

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
    document.getElementById('gate-local-btn')!.addEventListener('click', () => resolve('local'), { once: true });
    document.getElementById('gate-sync-btn')!.addEventListener('click', () => resolve('sync'), { once: true });
  });
}

export function hideWelcomeGate(): void {
  document.getElementById('welcome-gate')!.classList.remove('active');
}
