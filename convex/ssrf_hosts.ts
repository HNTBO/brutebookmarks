/**
 * Host and URL checks for SSRF protection. This module has no Node.js imports
 * so the frontend (src/data/favicon-lookup.ts) can share it. The network side
 * (DNS check, pinned connection, redirects) lives in ssrf_guard.ts.
 */

// ---------------------------------------------------------------------------
// Address classification
// ---------------------------------------------------------------------------

/** [network, prefix length] pairs for IPv4 ranges that must never be fetched. */
const BLOCKED_IPV4_CIDRS: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // 6to4 relay anycast
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, broadcast
];

function parseIPv4(address: string): number | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value;
}

const BLOCKED_IPV4_RANGES = BLOCKED_IPV4_CIDRS.map(([network, prefix]) => {
  const base = parseIPv4(network)!;
  const size = 2 ** (32 - prefix);
  return { start: base, end: base + size - 1 };
});

function isBlockedIPv4(value: number): boolean {
  return BLOCKED_IPV4_RANGES.some(({ start, end }) => value >= start && value <= end);
}

/** Expand an IPv6 address into its eight 16-bit groups. */
function parseIPv6(address: string): number[] | null {
  let text = address;
  const groups: number[] = [];

  // A trailing dotted IPv4 part (::ffff:1.2.3.4) counts as two groups.
  const lastColon = text.lastIndexOf(":");
  const tail = text.slice(lastColon + 1);
  let ipv4Tail: number[] = [];
  if (tail.includes(".")) {
    const v4 = parseIPv4(tail);
    if (v4 === null) return null;
    ipv4Tail = [Math.floor(v4 / 65536), v4 % 65536];
    text = text.slice(0, lastColon + 1) + "0";
    // The placeholder "0" is replaced by the two IPv4 groups below.
  }

  const halves = text.split("::");
  if (halves.length > 2) return null;
  const parseHalf = (half: string): number[] | null => {
    if (half === "") return [];
    const out: number[] = [];
    for (const group of half.split(":")) {
      if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
      out.push(parseInt(group, 16));
    }
    return out;
  };
  const head = parseHalf(halves[0]);
  const rest = halves.length === 2 ? parseHalf(halves[1]) : [];
  if (!head || !rest) return null;

  if (halves.length === 2) {
    const missing = 8 - head.length - rest.length - (ipv4Tail.length ? 1 : 0);
    if (missing < 0) return null;
    groups.push(...head, ...new Array<number>(missing).fill(0), ...rest);
  } else {
    groups.push(...head);
  }

  if (ipv4Tail.length) {
    groups.pop(); // drop the placeholder
    groups.push(...ipv4Tail);
  }
  return groups.length === 8 ? groups : null;
}

/** 4 or 6 for a valid IP address literal (no brackets), 0 otherwise. */
function ipVersion(address: string): 0 | 4 | 6 {
  if (parseIPv4(address) !== null) return 4;
  if (address.includes(":") && parseIPv6(address) !== null) return 6;
  return 0;
}

function embeddedIPv4(high: number, low: number): number {
  return high * 65536 + low;
}

function isBlockedIPv6(groups: number[]): boolean {
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;
  const firstSixZero = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0;

  // :: (unspecified), ::1 (loopback) and IPv4-compatible ::a.b.c.d
  if (firstSixZero) {
    if (g6 === 0 && (g7 === 0 || g7 === 1)) return true;
    return isBlockedIPv4(embeddedIPv4(g6, g7));
  }
  // IPv4-mapped ::ffff:a.b.c.d
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    return isBlockedIPv4(embeddedIPv4(g6, g7));
  }
  // IPv4-translated ::ffff:0:a.b.c.d
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0xffff && g5 === 0) {
    return isBlockedIPv4(embeddedIPv4(g6, g7));
  }
  // NAT64 64:ff9b::/96 and local-use 64:ff9b:1::/48 embed an IPv4 address.
  if (g0 === 0x64 && g1 === 0xff9b) {
    if (g2 === 1) return true;
    return isBlockedIPv4(embeddedIPv4(g6, g7));
  }
  // 6to4 2002::/16 embeds an IPv4 address in groups 1-2.
  if (g0 === 0x2002) return isBlockedIPv4(embeddedIPv4(g1, g2));
  // Teredo 2001:0::/32 and documentation 2001:db8::/32
  if (g0 === 0x2001 && (g1 === 0 || g1 === 0x0db8)) return true;
  // Discard-only 100::/64
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true;
  // Unique local fc00::/7
  if ((g0 & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10 and deprecated site-local fec0::/10
  if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return true;
  // Multicast ff00::/8
  if ((g0 & 0xff00) === 0xff00) return true;
  return false;
}

/**
 * True when an IP address literal is in a private, local or otherwise
 * non-public range. Anything that isn't a valid IP address counts as blocked.
 */
export function isPrivateAddress(address: string): boolean {
  const bare = normalizeHost(address).replace(/%.*$/, "");
  const version = ipVersion(bare);
  if (version === 4) {
    const value = parseIPv4(bare);
    return value === null || isBlockedIPv4(value);
  }
  if (version === 6) {
    const groups = parseIPv6(bare);
    return groups === null || isBlockedIPv6(groups);
  }
  return true;
}

/** Lowercase, strip IPv6 brackets and trailing dots. */
function normalizeHost(hostname: string): string {
  let host = hostname.trim().toLowerCase();
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  return host.replace(/\.+$/, "");
}

const BLOCKED_NAME_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".lan"];

/**
 * True when a URL hostname must never be fetched: private or special IP
 * literals (bracketed IPv6 included), localhost and local-only names, and
 * single-label names that only resolve through internal search domains.
 *
 * A public-looking name can still resolve to a private address; safeFetch()
 * checks the resolved addresses as well.
 */
export function isPrivateHost(hostname: string): boolean {
  const host = normalizeHost(hostname);
  if (!host) return true;
  if (ipVersion(host.replace(/%.*$/, ""))) return isPrivateAddress(host);
  if (host === "localhost") return true;
  if (BLOCKED_NAME_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (!host.includes(".")) return true;
  return false;
}

const ALLOWED_PORTS = new Set(["", "80", "443"]);

/**
 * Parse a URL and check that it may be fetched: http or https only, default
 * ports only, no embedded credentials, and a public host.
 * Throws an Error starting with "Blocked:" otherwise.
 */
export function assertPublicUrl(value: string | URL): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Blocked: invalid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Blocked: unsupported URL scheme");
  }
  if (!ALLOWED_PORTS.has(url.port)) {
    throw new Error("Blocked: non-standard port");
  }
  if (url.username || url.password) {
    throw new Error("Blocked: URL credentials");
  }
  if (isPrivateHost(url.hostname)) {
    throw new Error("Blocked: private host");
  }
  return url;
}

/** Non-throwing variant of assertPublicUrl(). */
export function isPublicHttpUrl(value: string): boolean {
  try {
    assertPublicUrl(value);
    return true;
  } catch {
    return false;
  }
}
