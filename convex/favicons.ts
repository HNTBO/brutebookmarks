"use node";

import { action } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { isPrivateHost, isPublicHttpUrl, safeFetch } from "./ssrf_guard";
import { parseIconLinks } from "./favicon_candidates";

const FETCH_TIMEOUT = 4000;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
// Bounds on outbound work per call (#47): each candidate costs up to two
// requests, and every byte read runs on the operator's Convex bill.
const MAX_ICON_CANDIDATES = 8;
const MAX_BULK_DOMAINS = 200;
const MAX_MANIFEST_BYTES = 64 * 1024;
const MAX_SVGL_BYTES = 256 * 1024;
/** A forced refresh of a domain looked up this recently is served from cache. */
const FORCE_REFRESH_COOLDOWN_MS = 10 * 60 * 1000;

/** forceRefresh only bypasses the cache when the entry isn't brand new. */
function canForceRefresh(cached: { fetchedAt: number } | null): boolean {
  return !cached || Date.now() - cached.fetchedAt >= FORCE_REFRESH_COOLDOWN_MS;
}

/** Read at most `limit` bytes of a body as text; more than that is treated as invalid. */
async function readBoundedText(resp: Response, limit: number): Promise<string | null> {
  const bytes = await readResponsePrefix(resp, limit + 1);
  if (bytes.length > limit) return null;
  return new TextDecoder().decode(bytes);
}
const FALLBACK_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // Retry provider fallbacks promptly
const USER_AGENT = "Mozilla/5.0 (compatible; BruteBookmarks/1.0)";
const SVGL_API_URL = "https://api.svgl.app";

function extractDomain(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function normalizeHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, "");
}

/**
 * Hosting platforms where every customer gets a subdomain. A site such as
 * someone.github.io is not GitHub, so it must not get GitHub's brand logo
 * (#64). For these the customer label is part of the registrable domain.
 */
const SHARED_HOST_SUFFIXES = [
  "github.io", "gitlab.io", "vercel.app", "netlify.app", "pages.dev", "workers.dev",
  "herokuapp.com", "web.app", "firebaseapp.com", "azurewebsites.net", "cloudfront.net",
  "blogspot.com", "wordpress.com", "glitch.me", "onrender.com", "fly.dev", "surge.sh",
];

function getRegistrableDomain(hostname: string): string {
  const normalized = normalizeHostname(hostname);
  const parts = normalized.split(".").filter(Boolean);
  if (parts.length <= 2) return normalized;
  const lastTwo = parts.slice(-2).join(".");
  if (SHARED_HOST_SUFFIXES.includes(lastTwo)) return parts.slice(-3).join(".");
  return lastTwo;
}

function normalizeBrandToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function getDomainLabel(domain: string): string {
  return normalizeBrandToken(getRegistrableDomain(domain).split(".")[0] ?? "");
}

async function fetchWithTimeout(
  url: string,
  options: { method?: string; headers?: Record<string, string> } = {},
): Promise<Response> {
  return safeFetch(url, {
    ...options,
    headers: { "User-Agent": USER_AGENT, ...options.headers },
    timeout: FETCH_TIMEOUT,
  });
}

function isFreshCacheEntry(cached: { fetchedAt: number; source: string }): boolean {
  if (cached.source === "google-s2") return false; // Historical unverified suggestion
  const isProviderFallback = [
    "apple-touch-icon",
    "html-link",
    "icon-horse",
    "duckduckgo",
    "google-s2-verified",
  ].includes(cached.source);
  const ttl = isProviderFallback ? FALLBACK_CACHE_TTL_MS : CACHE_TTL_MS;
  return Date.now() - cached.fetchedAt < ttl;
}

/** Release a response body that won't be read, closing its connection. */
async function discard(resp: Response): Promise<void> {
  await resp.body?.cancel().catch(() => {});
}

async function readResponsePrefix(resp: Response, limit = 4096): Promise<Uint8Array> {
  const reader = resp.body?.getReader();
  if (!reader) return new Uint8Array();

  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (length < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = limit - length;
      const chunk = value.length > remaining ? value.slice(0, remaining) : value;
      chunks.push(chunk);
      length += chunk.length;
      if (value.length > remaining) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  const prefix = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    prefix.set(chunk, offset);
    offset += chunk.length;
  }
  return prefix;
}

function hasImageSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  const ascii = new TextDecoder().decode(bytes);
  return (
    // PNG
    (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) ||
    // JPEG
    (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) ||
    // GIF
    ascii.startsWith("GIF87a") || ascii.startsWith("GIF89a") ||
    // ICO / CUR
    (bytes[0] === 0 && bytes[1] === 0 && (bytes[2] === 1 || bytes[2] === 2) && bytes[3] === 0) ||
    // WebP
    (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP") ||
    // AVIF
    ascii.slice(4, 12).includes("ftypavif") ||
    // SVG, optionally preceded by an XML declaration/comments/whitespace
    /<svg[\s>]/i.test(ascii.slice(0, 1024))
  );
}

// Check if a URL points to a valid image (HEAD, then a bounded GET fallback).
async function isValidIcon(url: string, { rejectIconHorseFallback = false } = {}): Promise<boolean> {
  // Candidates come from third-party HTML and manifests. safeFetch checks them
  // too; this skips obviously unsafe ones without spending a request.
  if (!isPublicHttpUrl(url)) return false;
  try {
    const head = await fetchWithTimeout(url, { method: "HEAD" });
    if (head.ok && rejectIconHorseFallback && head.headers.get("x-icon-fallback") === "true") return false;
    const contentType = head.headers.get("content-type") || "";
    const contentLength = Number(head.headers.get("content-length") || "0");
    if (head.ok && contentType.startsWith("image/") && contentLength > 0) {
      return true;
    }
  } catch {
    // HEAD is frequently unsupported for otherwise valid favicon files.
  }

  try {
    const resp = await fetchWithTimeout(url, {
      method: "GET",
      headers: {
        Accept: "image/avif,image/webp,image/svg+xml,image/*,*/*;q=0.8",
        Range: "bytes=0-4095",
      },
    });
    if (!resp.ok) {
      await discard(resp);
      return false;
    }
    if (rejectIconHorseFallback && resp.headers.get("x-icon-fallback") === "true") {
      await discard(resp);
      return false;
    }

    const bytes = await readResponsePrefix(resp);
    if (bytes.length === 0) return false;
    const contentType = (resp.headers.get("content-type") || "").toLowerCase();
    return contentType.startsWith("image/") || hasImageSignature(bytes);
  } catch {
    return false;
  }
}

// Parse web app manifest for icons
function parseManifestIcons(
  json: string,
  manifestUrl: string,
): { href: string; size: number }[] {
  try {
    const manifest = JSON.parse(json);
    if (!Array.isArray(manifest.icons)) return [];
    const results: { href: string; size: number }[] = [];
    for (const icon of manifest.icons) {
      if (!icon.src) continue;
      let href: string;
      try {
        href = new URL(icon.src, manifestUrl).href;
      } catch {
        continue;
      }
      let size = 0;
      if (icon.sizes && typeof icon.sizes === "string") {
        const dimMatch = icon.sizes.match(/(\d+)x(\d+)/);
        if (dimMatch) {
          size = Math.max(
            parseInt(dimMatch[1], 10),
            parseInt(dimMatch[2], 10),
          );
        }
      }
      results.push({ href, size });
    }
    results.sort((a, b) => {
      if (a.size === 0 && b.size === 0) return 0;
      if (a.size === 0) return 1;
      if (b.size === 0) return -1;
      return b.size - a.size;
    });
    return results;
  } catch {
    return [];
  }
}

type FaviconResult = { iconUrl: string; source: string };

type SvglRoute = string | { light?: string; dark?: string };

interface SvglIcon {
  title?: string;
  route?: SvglRoute;
  url?: string;
  brandUrl?: string;
}

function getSvglRoute(route: SvglRoute | undefined): string | null {
  if (!route) return null;
  if (typeof route === "string") return route;
  return route.dark ?? route.light ?? null;
}

function extractHostname(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return normalizeHostname(new URL(value).hostname);
  } catch {
    return null;
  }
}

function svglDomainMatches(icon: SvglIcon, domain: string): boolean {
  const targetDomain = getRegistrableDomain(domain);
  const hostnames = [
    extractHostname(icon.url),
    extractHostname(icon.brandUrl),
  ].filter((hostname): hostname is string => !!hostname);

  return hostnames.some((hostname) => getRegistrableDomain(hostname) === targetDomain);
}

function isSharedHostTenant(domain: string): boolean {
  const parts = normalizeHostname(domain).split(".").filter(Boolean);
  return parts.length > 2 && SHARED_HOST_SUFFIXES.includes(parts.slice(-2).join("."));
}

function svglTitleMatches(icon: SvglIcon, domain: string): boolean {
  if (!icon.title) return false;
  // stripe.vercel.app is someone's project, not Stripe: only a matching
  // brand URL may give a shared-host tenant a logo.
  if (isSharedHostTenant(domain)) return false;
  const domainLabel = getDomainLabel(domain);
  if (!domainLabel || domainLabel.length < 3) return false;
  return normalizeBrandToken(icon.title) === domainLabel;
}

function pickSvglIcon(icons: SvglIcon[], domain: string): SvglIcon | null {
  return (
    icons.find((icon) => svglDomainMatches(icon, domain)) ??
    icons.find((icon) => svglTitleMatches(icon, domain)) ??
    null
  );
}

async function searchSvglIcon(domain: string): Promise<FaviconResult | null> {
  try {
    const query = getDomainLabel(domain);
    if (!query || query.length < 3) return null;

    const resp = await fetchWithTimeout(
      `${SVGL_API_URL}?search=${encodeURIComponent(query)}`,
      { headers: { Accept: "application/json" } },
    );
    if (!resp.ok) {
      await discard(resp);
      return null;
    }

    const text = await readBoundedText(resp, MAX_SVGL_BYTES);
    if (text === null) return null;
    const icons = JSON.parse(text) as SvglIcon[];
    if (!Array.isArray(icons)) return null;

    const icon = pickSvglIcon(icons, domain);
    const iconUrl = getSvglRoute(icon?.route);
    if (!iconUrl) return null;

    return { iconUrl, source: "svgl" };
  } catch {
    return null;
  }
}

async function resolveForDomain(domain: string): Promise<FaviconResult | null> {
  const baseUrl = `https://${domain}`;
  let pageUrl = baseUrl;
  let html = "";
  try {
    const resp = await fetchWithTimeout(baseUrl, {
      headers: { Accept: "text/html" },
    });
    if (
      resp.ok &&
      resp.headers.get("content-type")?.includes("text/html")
    ) {
      pageUrl = resp.url || baseUrl;
      const reader = resp.body?.getReader();
      if (reader) {
        const decoder = new TextDecoder();
        while (html.length < 16384) {
          const { done, value } = await reader.read();
          if (done) break;
          html += decoder.decode(value, { stream: true });
        }
        await reader.cancel().catch(() => {});
      }
    } else {
      await discard(resp);
    }
  } catch {
    // Page fetch failed — continue to fallback tiers
  }

  const pageIcons = html ? parseIconLinks(html, pageUrl).slice(0, MAX_ICON_CANDIDATES) : [];

  if (html) {
    // Tier 1: Browser-declared favicons. These are what tabs/sidebars use,
    // and are more likely to retain transparency than Apple/PWA tiles.
    for (const icon of pageIcons.filter((candidate) => candidate.kind === "favicon")) {
      if (await isValidIcon(icon.href)) {
        return { iconUrl: icon.href, source: "html-favicon" };
      }
    }
  }

  // Tier 2: Browser-standard implicit favicon path.
  const conventionalFavicon = new URL("/favicon.ico", pageUrl).href;
  if (await isValidIcon(conventionalFavicon)) {
    return { iconUrl: conventionalFavicon, source: "favicon-ico" };
  }

  // Tier 3: Declared Apple touch icons, only after browser favicon options.
  for (const icon of pageIcons.filter((candidate) => candidate.kind === "apple-touch-icon")) {
    if (await isValidIcon(icon.href)) {
      return { iconUrl: icon.href, source: "apple-touch-icon" };
    }
  }

  // Tier 4: Conventional Apple touch paths.
  for (const iconUrl of [
    new URL("/apple-touch-icon.png", pageUrl).href,
    new URL("/apple-touch-icon-precomposed.png", pageUrl).href,
  ]) {
    if (await isValidIcon(iconUrl)) {
      return { iconUrl, source: "apple-touch-icon" };
    }
  }

  // Tier 5: Safari mask icons. They can still be a useful transparent SVG,
  // but often depend on a browser-supplied color.
  for (const icon of pageIcons.filter((candidate) => candidate.kind === "mask-icon")) {
    if (await isValidIcon(icon.href)) {
      return { iconUrl: icon.href, source: "mask-icon" };
    }
  }

  if (html) {
    // Tier 6: Web App Manifest
    const manifestMatch = html.match(
      /<link\s[^>]*rel\s*=\s*["']manifest["'][^>]*href\s*=\s*["']([^"']+)["'][^>]*>/i,
    ) ?? html.match(
      /<link\s[^>]*href\s*=\s*["']([^"']+)["'][^>]*rel\s*=\s*["']manifest["'][^>]*>/i,
    );
    if (manifestMatch) {
      try {
        const manifestUrl = new URL(manifestMatch[1], pageUrl).href;
        if (!isPublicHttpUrl(manifestUrl)) throw new Error("Blocked: manifest URL");
        const mResp = await fetchWithTimeout(manifestUrl);
        if (!mResp.ok) await discard(mResp);
        if (mResp.ok) {
          const mText = await readBoundedText(mResp, MAX_MANIFEST_BYTES);
          const mIcons = mText === null ? [] : parseManifestIcons(mText, manifestUrl).slice(0, MAX_ICON_CANDIDATES);
          for (const icon of mIcons) {
            if (await isValidIcon(icon.href)) {
              return { iconUrl: icon.href, source: "manifest" };
            }
          }
        }
      } catch {
        // Manifest fetch failed — continue
      }
    }
  }

  // Tier 7: SVGL brand logo library
  const svgl = await searchSvglIcon(domain);
  if (svgl) {
    return svgl;
  }

  // Tier 8: Icon Horse
  const iconHorse = `https://icon.horse/icon/${domain}`;
  if (await isValidIcon(iconHorse, { rejectIconHorseFallback: true })) {
    return { iconUrl: iconHorse, source: "icon-horse" };
  }

  // Tier 9: DuckDuckGo
  const ddg = `https://icons.duckduckgo.com/ip3/${domain}.ico`;
  if (await isValidIcon(ddg)) {
    return { iconUrl: ddg, source: "duckduckgo" };
  }

  // Ask for a 404 on a miss and check the HTTP response before accepting Google.
  const google = `https://s2.googleusercontent.com/s2/favicons?domain_url=${encodeURIComponent(baseUrl)}&alt=404&sz=64`;
  return await isValidIcon(google) ? { iconUrl: google, source: "google-s2-verified" } : null;
}

// --- Public actions ---

export const resolveFavicon = action({
  args: { url: v.string(), forceRefresh: v.optional(v.boolean()) },
  handler: async (ctx, { url, forceRefresh }): Promise<FaviconResult | { iconUrl: null; source: "not-found" }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const domain = extractDomain(url);
    if (!domain || isPrivateHost(domain)) {
      return { iconUrl: null, source: "not-found" };
    }

    // Check cache
    const cached = await ctx.runQuery(internal.faviconCache.getCachedFavicon, { domain });
    const bypassCache = forceRefresh && canForceRefresh(cached);
    if (!bypassCache && cached && isFreshCacheEntry(cached)) {
      return { iconUrl: cached.iconUrl, source: cached.source };
    }

    // Resolve
    const result = await resolveForDomain(domain);

    if (!result) return { iconUrl: null, source: "not-found" };

    // Cache result
    await ctx.runMutation(internal.faviconCache.upsertFaviconCache, {
      domain,
      iconUrl: result.iconUrl,
      source: result.source,
      fetchedAt: Date.now(),
    });

    return result;
  },
});

export const resolveFaviconBulk = action({
  args: {
    bookmarks: v.array(
      v.object({
        bookmarkId: v.string(),
        url: v.string(),
      }),
    ),
    forceRefresh: v.optional(v.boolean()),
  },
  handler: async (
    ctx,
    { bookmarks, forceRefresh },
  ): Promise<{ bookmarkId: string; iconUrl: string; source: string }[]> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    // Deduplicate by domain
    const domainMap = new Map<string, string[]>(); // domain -> bookmarkIds
    const bookmarkDomain = new Map<string, string>(); // bookmarkId -> domain
    for (const bk of bookmarks) {
      const domain = extractDomain(bk.url);
      if (!domain || isPrivateHost(domain)) continue;
      bookmarkDomain.set(bk.bookmarkId, domain);
      if (!domainMap.has(domain)) {
        domainMap.set(domain, []);
      }
      domainMap.get(domain)!.push(bk.bookmarkId);
    }

    // Resolve each unique domain, at most MAX_BULK_DOMAINS per call; the
    // client asks again for the rest.
    const domainResults = new Map<string, FaviconResult>();
    for (const domain of [...domainMap.keys()].slice(0, MAX_BULK_DOMAINS)) {
      // Check cache (unless a force refresh is allowed for this domain)
      const cached = await ctx.runQuery(internal.faviconCache.getCachedFavicon, { domain });
      if (!(forceRefresh && canForceRefresh(cached)) && cached && isFreshCacheEntry(cached)) {
        domainResults.set(domain, {
          iconUrl: cached.iconUrl,
          source: cached.source,
        });
        continue;
      }

      const result = await resolveForDomain(domain);
      if (!result) continue;
      domainResults.set(domain, result);

      // Cache
      await ctx.runMutation(internal.faviconCache.upsertFaviconCache, {
        domain,
        iconUrl: result.iconUrl,
        source: result.source,
        fetchedAt: Date.now(),
      });
    }

    // Map results back to bookmarkIds
    const results: { bookmarkId: string; iconUrl: string; source: string }[] =
      [];
    for (const bk of bookmarks) {
      const domain = bookmarkDomain.get(bk.bookmarkId);
      if (!domain) continue;
      const result = domainResults.get(domain);
      if (result) {
        results.push({
          bookmarkId: bk.bookmarkId,
          iconUrl: result.iconUrl,
          source: result.source,
        });
      }
    }

    return results;
  },
});
