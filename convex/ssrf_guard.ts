/// <reference types="node" />
"use node";

/**
 * Shared SSRF protection for the Node.js Convex actions (favicons.ts and
 * metadata.ts). Every outbound request must go through safeFetch(), which:
 *
 * - checks the scheme, port, credentials and host of every hop, the first one
 *   included, before any request is sent;
 * - resolves the hostname itself and refuses the request when any resolved
 *   address is private, then connects only to the addresses it checked, so a
 *   DNS answer that changes between the check and the connection (rebinding)
 *   can't redirect the request;
 * - follows redirects manually so each hop gets the same checks.
 */

import { lookup as dnsLookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import * as http from "node:http";
import * as https from "node:https";
import { pipeline, Readable, type Transform } from "node:stream";
import * as zlib from "node:zlib";
import { assertPublicUrl, isPrivateAddress } from "./ssrf_hosts";

export { assertPublicUrl, isPrivateAddress, isPrivateHost, isPublicHttpUrl } from "./ssrf_hosts";

// ---------------------------------------------------------------------------
// DNS check pinned to the connection
// ---------------------------------------------------------------------------

type LookupError = Error & { code?: string };

type LookupCallback = (
  err: LookupError | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

/**
 * A `lookup` function for http.request(). It resolves every address for the
 * hostname, fails when any of them is private, and hands only the checked
 * addresses to the socket, so the connection goes to an address that passed
 * the check.
 */
export function safeLookup(
  hostname: string,
  options: { all?: boolean; family?: number | string } | number | undefined,
  callback: LookupCallback,
): void {
  const all = typeof options === "object" && options !== null && options.all === true;
  dnsLookup(hostname, { all: true, verbatim: true }).then(
    (addresses: LookupAddress[]) => {
      if (addresses.length === 0) {
        const err: LookupError = new Error(`Blocked: ${hostname} did not resolve`);
        err.code = "ENOTFOUND";
        callback(err, all ? [] : "", undefined);
        return;
      }
      if (addresses.some((entry: LookupAddress) => isPrivateAddress(entry.address))) {
        const err: LookupError = new Error("Blocked: host resolves to a private address");
        err.code = "EBLOCKED";
        callback(err, all ? [] : "", undefined);
        return;
      }
      if (all) {
        callback(null, addresses);
      } else {
        callback(null, addresses[0].address, addresses[0].family);
      }
    },
    (err: LookupError) => callback(err, all ? [] : "", undefined),
  );
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

export type SafeFetchOptions = {
  method?: string;
  headers?: HeadersInit;
  /** One deadline for each hop, covering the response body too (ms). */
  timeout?: number;
  /** Largest response body accepted, in bytes on the wire. */
  maxBytes?: number;
};

/** Default cap on a response body; callers read far less (HTML prefixes, icons, manifests). */
export const DEFAULT_MAX_BYTES = 1024 * 1024;

/** One request, no redirect handling. Replaced in unit tests. */
export type Transport = (url: URL, options: { method: string; headers: Headers; timeout: number; maxBytes?: number }) => Promise<Response>;

const NULL_BODY_STATUSES = new Set([101, 103, 204, 205, 304]);

function createDecoder(encoding: string): Transform | null {
  if (encoding === "gzip" || encoding === "x-gzip") return zlib.createGunzip();
  if (encoding === "deflate") return zlib.createInflate();
  if (encoding === "br") return zlib.createBrotliDecompress();
  return null;
}

/**
 * Decode the response body. pipeline() forwards a failure or early close on
 * either side to the other, so a connection reset mid-body rejects the reader
 * and cancelling the reader closes the socket.
 */
function decodeBody(res: http.IncomingMessage): Readable {
  const encoding = String(res.headers["content-encoding"] || "").trim().toLowerCase();
  const decoder = createDecoder(encoding);
  if (!decoder) return res;
  pipeline(res, decoder, () => {});
  return decoder;
}

/** Real transport: node http/https with the pinned DNS check. */
export const nodeTransport: Transport = (url, { method, headers, timeout, maxBytes = DEFAULT_MAX_BYTES }) =>
  new Promise<Response>((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const outgoing: Record<string, string> = {};
    headers.forEach((value, key) => {
      outgoing[key] = value;
    });
    if (!("accept-encoding" in outgoing)) {
      // A byte range of a compressed body can't be decoded, so ranged
      // requests ask for the identity encoding (as fetch does).
      outgoing["accept-encoding"] = "range" in outgoing ? "identity" : "gzip, deflate, br";
    }

    const req = client.request(url, {
      method,
      headers: outgoing,
      lookup: safeLookup as unknown as http.RequestOptions["lookup"],
      // Never reuse a socket that was opened for another hostname.
      agent: false,
    });

    // One deadline for the whole exchange: a server that sends headers and
    // then stalls the body can't keep the action alive.
    let activeResponse: http.IncomingMessage | null = null;
    const timer = setTimeout(() => {
      const error = new Error("Request timed out");
      if (activeResponse) activeResponse.destroy(error);
      else req.destroy(error);
    }, timeout);

    req.on("error", (err: Error) => {
      clearTimeout(timer);
      reject(err);
    });

    req.on("response", (res: http.IncomingMessage) => {
      activeResponse = res;
      res.once("close", () => clearTimeout(timer));
      let received = 0;
      res.on("data", (chunk: Buffer) => {
        received += chunk.length;
        if (received > maxBytes) res.destroy(new Error("Response too large"));
      });
      const status = res.statusCode ?? 0;
      const responseHeaders = new Headers();
      for (let i = 0; i + 1 < res.rawHeaders.length; i += 2) {
        try {
          responseHeaders.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
        } catch {
          // Skip header values that the Headers class rejects.
        }
      }

      const hasBody = method !== "HEAD" && !NULL_BODY_STATUSES.has(status);
      let body: ReadableStream<Uint8Array> | null = null;
      if (hasBody) {
        const stream = decodeBody(res);
        body = Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
      } else {
        res.resume();
      }

      let response: Response;
      try {
        response = new Response(body, {
          status: status >= 200 && status <= 599 ? status : 502,
          statusText: res.statusMessage,
          headers: responseHeaders,
        });
      } catch (err) {
        res.destroy();
        reject(err);
        return;
      }
      Object.defineProperty(response, "url", { value: url.href });
      resolve(response);
    });

    req.end();
  });

// ---------------------------------------------------------------------------
// safeFetch
// ---------------------------------------------------------------------------

const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Follow redirects manually and check every hop, the first one included,
 * with assertPublicUrl() before it is requested. Exported for unit tests.
 */
export async function followRedirects(
  url: string,
  options: SafeFetchOptions,
  transport: Transport,
): Promise<Response> {
  const { timeout = 4000, headers, maxBytes } = options;
  let method = (options.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    throw new Error("Blocked: only GET and HEAD are allowed");
  }
  let current = assertPublicUrl(url);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await transport(current, {
      method,
      headers: new Headers(headers),
      timeout,
      maxBytes,
    });

    const location = response.headers.get("location");
    if (!REDIRECT_STATUSES.has(response.status) || !location) {
      return response;
    }
    await response.body?.cancel().catch(() => {});

    let next: URL;
    try {
      next = new URL(location, current);
    } catch {
      throw new Error("Blocked: invalid redirect URL");
    }
    current = assertPublicUrl(next);
    if (response.status === 303 && method !== "HEAD") method = "GET";
  }

  throw new Error("Blocked: too many redirects");
}

/**
 * Fetch a public http(s) URL with SSRF protection. Only GET and HEAD are
 * supported. Rejects with an Error starting with "Blocked:" when a hop is
 * refused.
 */
export async function safeFetch(url: string, options: SafeFetchOptions = {}): Promise<Response> {
  return followRedirects(url, options, nodeTransport);
}
