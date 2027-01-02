// Type-only — erased at compile time
type ClerkInstance = import('@clerk/clerk-js').Clerk;

import { setAppMode } from '../data/local-storage';
import { BRIDGE_VERSION } from '../shared/bridge-types';
import type { BridgeMsgDisconnect, BridgeMsgAuth } from '../shared/bridge-types';
import { guardSignOut, rememberGoogleSignIn, tryGoogleReauth } from './google-reauth';

let clerk: ClerkInstance | null = null;
const mountedUserButtonTargets = new WeakSet<HTMLElement>();
const avatarObservers = new WeakMap<HTMLElement, MutationObserver>();
const monitoredAvatarImages = new WeakSet<HTMLImageElement>();

// Clerk 6 ships its sign-in window and user button in a separate script.
// Each version, its Subresource Integrity hash, the <link rel="preload">
// in index.html and the script-src path in the CSP (index.html and
// vercel.json) must change together; tests/unit/security-headers.test.ts
// checks that they match. Compute a new hash with:
//   curl -sL <url> | openssl dgst -sha384 -binary | openssl base64 -A
export const CLERK_SCRIPTS = {
  core: {
    url: 'https://cdn.jsdelivr.net/npm/@clerk/clerk-js@6.50.6/dist/clerk.browser.js',
    integrity: 'sha384-yaVr8K9B6QGjCTeLiGfHrSjvEJEzg24KfLdDUvJvlOWhrI8MnifNubpByhekRdPH',
  },
  ui: {
    url: 'https://cdn.jsdelivr.net/npm/@clerk/ui@1.48.0/dist/ui.browser.js',
    integrity: 'sha384-v+1neHP9qX0PG6EdhWtUAdMu2kXIrvBPksPwPborIODxLqF8vKl4Nvqd1epKv/4b',
  },
};

declare global {
  interface Window {
    __BB_MOCK_CLERK__?: ClerkInstance;
  }
}

/**
 * Inject one of Clerk's CDN scripts and wait until it has set its global.
 * The browser may already have the file cached thanks to the <link rel="preload"> in index.html.
 * The globals may be set just after the load event, so poll for them.
 */
function loadClerkScript(
  { url, integrity }: { url: string; integrity: string },
  globalName: 'Clerk' | '__internal_ClerkUICtor',
  publishableKey?: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.integrity = integrity;
    if (publishableKey) script.dataset.clerkPublishableKey = publishableKey;
    script.src = url;

    script.addEventListener('load', () => {
      const start = Date.now();
      const check = () => {
        if ((window as any)[globalName]) {
          resolve();
        } else if (Date.now() - start > 10000) {
          reject(new Error(`${globalName} not available on window after 10s`));
        } else {
          setTimeout(check, 50);
        }
      };
      check();
    });

    script.addEventListener('error', () =>
      reject(new Error(`Failed to load ${url}`))
    );

    document.head.appendChild(script);
  });
}

export async function initClerk(): Promise<ClerkInstance | null> {
  try {
    if (import.meta.env.DEV && window.__BB_MOCK_CLERK__) {
      clerk = window.__BB_MOCK_CLERK__;
      if (clerk.user) {
        mountUserButton();
      }
      return clerk;
    }

    // The publishable key is baked in at build time (VITE_CLERK_PUBLISHABLE_KEY).
    const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;

    if (!publishableKey) {
      console.log('[Auth] No Clerk key configured - running without auth');
      return null;
    }

    console.log('[Auth] Loading Clerk SDK from CDN...');
    // Sessions and sync only need the core script, so do not wait for the
    // sign-in window's script here: Clerk mounts its components once it arrives.
    const clerkUI = loadClerkScript(CLERK_SCRIPTS.ui, '__internal_ClerkUICtor')
      .then(() => (window as any).__internal_ClerkUICtor);
    clerkUI.catch((err) => console.error('[Auth] Clerk interface unavailable:', err));
    await loadClerkScript(CLERK_SCRIPTS.core, 'Clerk', publishableKey);

    // With data-clerk-publishable-key, window.Clerk is the auto-created instance
    clerk = (window as any).Clerk;
    if (!clerk) {
      throw new Error('Clerk instance not available after script load');
    }

    console.log('[Auth] Clerk instance ready, calling load()...');
    await clerk.load({
      ui: { ClerkUI: clerkUI },
      afterSignOutUrl: '/',
    });

    console.log('[Auth] Clerk loaded, user:', clerk.user ? 'signed in' : 'not signed in');
    guardSignOut(clerk);

    if (clerk.user) {
      mountUserButton();
    } else {
      console.log('[Auth] Showing sign-in overlay');
      showSignInOverlay({ showLocalEscape: true });
      void tryGoogleReauth(clerk);
    }

    // Listen for user sign-in/sign-out events
    clerk.addListener(({ user }) => {
      if (user) {
        if (clerk) rememberGoogleSignIn(clerk);
        removeSignInOverlay();
        mountUserButton();
        if (_signInResolve) {
          _signInResolve(true);
          _signInResolve = null;
        }
      } else {
        // User signed out — notify the extension to clear its auth state and
        // cached snapshot. main.ts removes the cached library from the page.
        const msg: BridgeMsgDisconnect = { type: 'BB_EXT_DISCONNECT', v: BRIDGE_VERSION };
        window.postMessage(msg, window.location.origin);
      }
    });

    return clerk;
  } catch (err) {
    console.error('[Auth] Error:', err);
    return null;
  }
}

function mountUserButton(): void {
  if (!clerk) return;

  // Mount to both desktop and mobile avatar containers
  const targets = ['clerk-user-button', 'mobile-avatar-btn'];
  for (const id of targets) {
    const container = document.getElementById(id) as HTMLDivElement | null;
    if (!container) continue;
    const mount = container.querySelector<HTMLDivElement>('.clerk-user-button-mount') ?? container;

    // The DOM marker survives a re-evaluated module (for example after an HMR
    // update), while the WeakSet above does not. Without it, a second Clerk
    // root can be appended to the same target and show two profile pictures.
    const alreadyMounted = mount.dataset.clerkUserButtonMounted === 'true'
      || mount.querySelector('.cl-userButtonRootBox, .cl-userButtonTrigger') !== null;

    if (!mountedUserButtonTargets.has(mount) && !alreadyMounted) {
      // Mark before calling Clerk so concurrent/re-entrant initialization is
      // also idempotent. Clerk's mountUserButton API is synchronous.
      mount.dataset.clerkUserButtonMounted = 'true';
      mountedUserButtonTargets.add(mount);
      try {
        clerk.mountUserButton(mount);
      } catch (error) {
        delete mount.dataset.clerkUserButtonMounted;
        mountedUserButtonTargets.delete(mount);
        throw error;
      }
    } else if (alreadyMounted) {
      mount.dataset.clerkUserButtonMounted = 'true';
      mountedUserButtonTargets.add(mount);
    }

    monitorAvatarImage(container, mount);
  }
}

/**
 * Keep our local avatar visible until Clerk's remote image has actually loaded.
 * `user.hasImage` only describes account metadata; it does not guarantee that
 * the Google/Clerk image request succeeded in this browser session.
 */
function monitorAvatarImage(container: HTMLElement, mount: HTMLElement): void {
  const syncFallback = () => {
    const images = Array.from(mount.querySelectorAll<HTMLImageElement>('.cl-avatarImage'));

    for (const image of images) {
      if (monitoredAvatarImages.has(image)) continue;
      monitoredAvatarImages.add(image);
      image.addEventListener('load', syncFallback);
      image.addEventListener('error', syncFallback);
    }

    const hasLoadedImage = images.some(
      (image) => image.complete && image.naturalWidth > 0 && image.naturalHeight > 0,
    );
    container.classList.toggle('avatar-image-loaded', hasLoadedImage);
  };

  avatarObservers.get(mount)?.disconnect();
  const observer = new MutationObserver(syncFallback);
  observer.observe(mount, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['src'],
  });
  avatarObservers.set(mount, observer);
  syncFallback();
}

// --- Account lifecycle hook (wired by main.ts) ---
let _localModeChosenHandler: (() => void) | null = null;

/** Called when the user picks "Use locally instead" on the sign-in overlay. */
export function onLocalModeChosen(handler: () => void): void {
  _localModeChosenHandler = handler;
}

// Resolvers for sign-in completion (used by triggerSignIn)
let _signInResolve: ((signedIn: boolean) => void) | null = null;
let _escapeKeyHandler: ((e: KeyboardEvent) => void) | null = null;

function dismissSignInOverlay(): void {
  // Only act if the overlay is actually showing
  if (!document.getElementById('auth-overlay')) return;
  setAppMode('local');
  _localModeChosenHandler?.();
  removeSignInOverlay();
  if (_signInResolve) {
    _signInResolve(false);
    _signInResolve = null;
  }
}

function showSignInOverlay(options?: { showLocalEscape?: boolean }): void {
  const overlay = document.createElement('div');
  overlay.id = 'auth-overlay';
  overlay.classList.add('auth-overlay');

  const signInContainer = document.createElement('div');
  signInContainer.id = 'clerk-sign-in';
  overlay.appendChild(signInContainer);

  if (options?.showLocalEscape) {
    const escapeBtn = document.createElement('button');
    escapeBtn.textContent = 'Use locally instead';
    escapeBtn.classList.add('auth-escape-btn');
    escapeBtn.addEventListener('click', dismissSignInOverlay);
    overlay.appendChild(escapeBtn);
  }

  // Escape key dismisses the overlay (cleaned up in removeSignInOverlay)
  _escapeKeyHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') dismissSignInOverlay();
  };
  document.addEventListener('keydown', _escapeKeyHandler);

  document.body.appendChild(overlay);

  if (clerk) {
    clerk.mountSignIn(signInContainer, {
      fallbackRedirectUrl: window.location.origin,
    });
  }
}

function removeSignInOverlay(): void {
  const overlay = document.getElementById('auth-overlay');
  if (overlay) overlay.remove();
  // Clean up Escape key listener so it doesn't leak after sign-in
  if (_escapeKeyHandler) {
    document.removeEventListener('keydown', _escapeKeyHandler);
    _escapeKeyHandler = null;
  }
}

/**
 * Trigger sign-in flow. Returns true if user ends up signed in.
 * Used by upgradeToSync() for local→sync migration.
 */
export async function triggerSignIn(): Promise<boolean> {
  // Already signed in
  if (clerk?.user) return true;

  // Clerk not loaded yet — init it first. When nobody is signed in, initClerk
  // shows the sign-in overlay; wait for a sign-in or "Use locally instead"
  // instead of reporting the open overlay as an abandoned sign-in.
  if (!clerk) {
    const result = await initClerk();
    if (!result) return false;
    if (result.user) return true;
    return new Promise<boolean>((resolve) => {
      let unsubscribe: (() => void) | undefined;
      // Both outcomes (sign-in, or "Use locally instead") drop the listener.
      const finish = (signedIn: boolean) => {
        unsubscribe?.();
        resolve(signedIn);
      };
      _signInResolve = finish;
      unsubscribe = result.addListener(({ user }) => {
        if (!user || _signInResolve !== finish) return;
        _signInResolve = null;
        finish(true);
      });
    });
  }

  // Clerk loaded but user not signed in — show overlay and wait
  return new Promise<boolean>((resolve) => {
    _signInResolve = resolve;
    showSignInOverlay({ showLocalEscape: true });
  });
}

export async function getAuthToken(options?: { template?: string; skipCache?: boolean }): Promise<string | null> {
  if (!clerk?.session) return null;
  try {
    return await clerk.session.getToken(options);
  } catch {
    return null;
  }
}

export function getCurrentUser() {
  return clerk?.user || null;
}

export function getClerkInstance(): ClerkInstance | null {
  return clerk;
}

// --- Browser extension auth bridge ---

/**
 * Send a fresh Convex JWT to the browser extension (if installed).
 * The extension's content script listens for BB_EXT_AUTH messages via postMessage.
 */
async function sendTokenToExtension(): Promise<void> {
  if (!clerk?.session) return;
  try {
    const token = await clerk.session.getToken({ template: 'convex' });
    if (token) {
      const msg: BridgeMsgAuth = { type: 'BB_EXT_AUTH', v: BRIDGE_VERSION, token };
      window.postMessage(msg, window.location.origin);
    }
  } catch {
    // Silently ignore — extension may not be installed
  }
}

/**
 * Start listening for extension token requests and auto-send on login.
 * Called once after Clerk initializes with an authenticated user.
 */
let _bridgeInitialized = false;

export function initExtensionBridge(): void {
  if (_bridgeInitialized) return;
  _bridgeInitialized = true;

  // Send token immediately (extension content script may already be waiting)
  sendTokenToExtension();

  // Listen for explicit token requests from the extension content script
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (event.origin !== window.location.origin) return;
    if (event.data?.type === 'BB_EXT_REQUEST_TOKEN') {
      sendTokenToExtension();
    }
  });
}
