"use node";

import { action } from "./_generated/server";
import { v } from "convex/values";
import { isPublicHttpUrl, safeFetch } from "./ssrf_guard";

// Common title suffixes to strip (site names appended after separators)
const SUFFIX_PATTERN =
  /\s*[\-–—|·•]\s*(YouTube|Reddit|GitHub|Wikipedia|X|Twitter|Facebook|LinkedIn|Medium|Stack Overflow|Amazon|Google).*$/i;

function decodeHTMLEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

/** The page's own title, or null when it has none: the client then names the link after its host. */
export const fetchPageTitle = action({
  args: { url: v.string() },
  handler: async (ctx, { url }): Promise<{ title: string | null }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    // Only public http(s) URLs are fetched (SSRF protection). safeFetch
    // repeats this check for every hop and for the resolved addresses.
    if (!isPublicHttpUrl(url)) {
      return { title: null };
    }

    try {
      const response = await safeFetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; BruteBookmarks/1.0)",
          Accept: "text/html",
        },
        timeout: 4000,
      });

      if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) {
        await response.body?.cancel().catch(() => {});
        return { title: null };
      }

      // Read only first 16KB
      const reader = response.body?.getReader();
      if (!reader) return { title: null };

      let html = "";
      const decoder = new TextDecoder();
      while (html.length < 16384) {
        const { done, value } = await reader.read();
        if (done) break;
        html += decoder.decode(value, { stream: true });
      }
      await reader.cancel().catch(() => {});

      const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (!match) return { title: null };

      let title = decodeHTMLEntities(match[1]).trim();
      title = title.replace(/\s+/g, " ");

      title = title.replace(SUFFIX_PATTERN, "").trim();

      return { title: title || null };
    } catch {
      return { title: null };
    }
  },
});
