// Build-time settings both wxt.config.ts files share. Never import this from
// extension code.
const DEFAULT_APP_ORIGIN = 'https://brutebookmarks.com';
const PRODUCTION_CLERK_SYNC_HOST = 'https://clerk.brutebookmarks.com';

interface PermissionOptions {
  browser: string;
  mode: string;
  /** Permissions besides storage and bookmarks. */
  extraPermissions?: string[];
  /** Ask for access to the app's own address. */
  includeAppHost?: boolean;
}

/** Manifest permissions, with a check that a production Chrome build can sign in. */
export function getPermissions({ browser, mode, extraPermissions = [], includeAppHost = false }: PermissionOptions): {
  permissions: string[];
  host_permissions: string[];
} {
  const publishableKey = process.env.VITE_CLERK_PUBLISHABLE_KEY;
  const frontendApi = process.env.VITE_CLERK_FRONTEND_API || decodeFrontendApi(publishableKey);
  const appOrigin = process.env.VITE_APP_URL || DEFAULT_APP_ORIGIN;
  const syncHost = process.env.VITE_CLERK_SYNC_HOST || appOrigin;

  if (browser === 'chrome' && mode === 'production') {
    if (!publishableKey?.startsWith('pk_live_')) {
      throw new Error('Production Chromium builds require a Clerk pk_live_ key in VITE_CLERK_PUBLISHABLE_KEY.');
    }
    if (!frontendApi) throw new Error('Production Chromium builds require VITE_CLERK_FRONTEND_API.');
    if (syncHost !== PRODUCTION_CLERK_SYNC_HOST) {
      throw new Error(`VITE_CLERK_SYNC_HOST must be ${PRODUCTION_CLERK_SYNC_HOST} in production.`);
    }
  }

  const permissions = ['storage', 'bookmarks', ...extraPermissions];
  const hosts = new Set(['https://*.convex.cloud/*']);
  if (includeAppHost) hosts.add(hostPattern(appOrigin));
  if (browser === 'chrome' && publishableKey) {
    permissions.push('cookies');
    if (frontendApi) hosts.add(hostPattern(frontendApi));
    hosts.add(hostPattern(syncHost));
  }
  return { permissions, host_permissions: [...hosts] };
}

/**
 * Settings that let an extension bundle code from outside its own folder:
 * packages resolve from that extension's node_modules, and the source archive
 * Mozilla reviews contains every file the build needs.
 */
export function sharedBuild(extension: 'quicksave' | 'newtab') {
  return {
    vite: () => ({ resolve: { dedupe: ['wxt', 'convex', '@clerk/chrome-extension'] } }),
    zipSources: {
      sourcesRoot: '..',
      includeSources: [`${extension}/**`, `${extension}/.env.production`, 'extensions-shared/**', 'src/assets/back.svg', 'src/features/letter-filter.ts', 'src/shared/bridge-types.ts', 'src/utils/interaction-constants.ts'],
      excludeSources: [`${extension}/.output/**`, `${extension}/.wxt/**`, `${extension}/node_modules/**`],
    },
  };
}

function hostPattern(origin: string): string {
  return `${origin.trim().replace(/\/+$/, '')}/*`;
}

function decodeFrontendApi(key?: string): string | null {
  const encoded = key?.split('_').slice(2).join('_');
  if (!encoded) return null;
  const decoded = Buffer.from(encoded, 'base64').toString('utf8').replace(/\$$/, '');
  return decoded ? `https://${decoded}` : null;
}
