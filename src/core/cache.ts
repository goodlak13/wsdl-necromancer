/**
 * cache.ts — in-memory LRU cache for parsed ServiceIR objects.
 *
 * Requirements: 1.1 (fetch with TTL), 6.2 (avoid re-parsing on every invoke)
 *
 * - Keyed by SHA-256 of the WSDL URL.
 * - TTL: 10 minutes.
 * - Max entries: 50.
 * - On Vercel serverless the cache is per-instance; correctness never depends
 *   on a cache hit — a miss simply re-fetches and re-parses.
 */

import { LRUCache } from "lru-cache";
import { createHash } from "crypto";
import type { ServiceIR } from "@/core/ir/types";
import { parseWsdl } from "@/core/wsdl/parse";
import { fetchSafe } from "@/runtime/fetch-safe";

// ---------------------------------------------------------------------------
// Cache instance
// ---------------------------------------------------------------------------

const TTL_MS = 10 * 60 * 1000; // 10 minutes

const cache = new LRUCache<string, ServiceIR>({
  max: 50,
  ttl: TTL_MS,
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function cacheKey(wsdlUrl: string): string {
  return createHash("sha256").update(wsdlUrl).digest("hex");
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Return the parsed ServiceIR for a WSDL URL, using the cache when possible.
 *
 * On cache miss the URL is fetched with `fetchSafe` (SSRF-protected, 10 s
 * timeout, 2 MB cap) and the result is stored in the cache.
 *
 * @param wsdlUrl  - The absolute URL of the WSDL document.
 * @param fetchFn  - Optional override for `fetchSafe` (used in tests).
 */
export async function getOrParse(
  wsdlUrl: string,
  fetchFn: (url: string) => Promise<string> = fetchSafe,
): Promise<ServiceIR> {
  const key = cacheKey(wsdlUrl);

  const cached = cache.get(key);
  if (cached) return cached;

  const wsdlText = await fetchFn(wsdlUrl);
  const ir = parseWsdl(wsdlText, { wsdlUrl });

  cache.set(key, ir);
  return ir;
}

/**
 * Evict the cached IR for a URL.  Useful in tests.
 */
export function evict(wsdlUrl: string): void {
  cache.delete(cacheKey(wsdlUrl));
}

/**
 * Clear the entire cache.  Useful in tests.
 */
export function clearCache(): void {
  cache.clear();
}
