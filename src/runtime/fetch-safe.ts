/**
 * fetchSafe — SSRF-safe HTTP fetch for untrusted WSDL URLs.
 *
 * Enforces:
 *   - Scheme allow-list (http/https only)
 *   - Hostname resolution + private/loopback/link-local IP block
 *   - 10-second AbortController timeout
 *   - 2 MB response size cap (via Content-Length header and stream accounting)
 *
 * Requirements: 1.1, 1.3
 */

import dns from "dns/promises";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

// ---------------------------------------------------------------------------
// Error type
// ---------------------------------------------------------------------------

export type FetchSafeErrorCode =
  | "URL_NOT_ALLOWED"
  | "TIMEOUT"
  | "SIZE_EXCEEDED"
  | "FETCH_ERROR";

export class FetchSafeError extends Error {
  readonly code: FetchSafeErrorCode;

  constructor(code: FetchSafeErrorCode, message: string) {
    super(message);
    this.name = "FetchSafeError";
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// IP-range guards
// ---------------------------------------------------------------------------

/**
 * Parse a dotted-decimal IPv4 string into a 32-bit unsigned integer.
 * Returns `null` if the string is not a valid dotted-decimal address.
 */
function parseIPv4(addr: string): number | null {
  const parts = addr.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    const byte = Number(part);
    if (!Number.isInteger(byte) || byte < 0 || byte > 255) return null;
    n = (n << 8) | byte;
  }
  // Convert to unsigned 32-bit integer
  return n >>> 0;
}

/** True when the IPv4 address (as uint32) falls within the given CIDR range. */
function inIPv4Range(ip: number, base: number, prefixLen: number): boolean {
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ip & mask) === (base & mask);
}

/** True when addr is a private, loopback, or link-local IPv4 address. */
function isBlockedIPv4(addr: string): boolean {
  const ip = parseIPv4(addr);
  if (ip === null) return false;

  return (
    // 127.0.0.0/8  — loopback
    inIPv4Range(ip, 0x7f000000, 8) ||
    // 10.0.0.0/8   — private
    inIPv4Range(ip, 0x0a000000, 8) ||
    // 172.16.0.0/12 — private
    inIPv4Range(ip, 0xac100000, 12) ||
    // 192.168.0.0/16 — private
    inIPv4Range(ip, 0xc0a80000, 16) ||
    // 169.254.0.0/16 — link-local
    inIPv4Range(ip, 0xa9fe0000, 16)
  );
}

/** True when addr is a private, loopback, or link-local IPv6 address. */
function isBlockedIPv6(addr: string): boolean {
  // Normalise: strip zone ID (e.g. "fe80::1%eth0")
  const bare = addr.split("%")[0].toLowerCase();

  // ::1 — loopback
  if (bare === "::1") return true;

  // Parse first 16-bit group to detect fe80::/10 and fc00::/7
  // We only need the top two octets of the full address.
  const groups = bare.split(":");

  // Expand :: shorthand enough to read the first group
  const firstGroup = groups[0] === "" ? "0" : groups[0];
  const firstWord = parseInt(firstGroup, 16);
  if (isNaN(firstWord)) return false;

  // fe80::/10 — link-local (top 10 bits: 1111 1110 10xx xxxx)
  if ((firstWord & 0xffc0) === 0xfe80) return true;

  // fc00::/7  — ULA / private (top 7 bits: 1111 110x)
  if ((firstWord & 0xfe00) === 0xfc00) return true;

  return false;
}

/** True when the resolved IP address should be blocked. */
function isBlockedAddress(addr: string): boolean {
  return isBlockedIPv4(addr) || isBlockedIPv6(addr);
}

// ---------------------------------------------------------------------------
// DNS resolution (extracted for testability)
// ---------------------------------------------------------------------------

export async function resolveHostname(hostname: string): Promise<string[]> {
  const result = await dns.lookup(hostname, { all: true });
  return result.map((r) => r.address);
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * Safely fetch a URL and return its body as a string.
 *
 * @throws {FetchSafeError} with code:
 *   - `'URL_NOT_ALLOWED'`  — non-http/https scheme or SSRF-blocked host
 *   - `'TIMEOUT'`          — fetch did not complete within 10 s
 *   - `'SIZE_EXCEEDED'`    — response body exceeds 2 MB
 *   - `'FETCH_ERROR'`      — other network-level error
 */
export async function fetchSafe(url: string): Promise<string> {
  // --- 1. Validate scheme -----------------------------------------------
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new FetchSafeError("URL_NOT_ALLOWED", `Invalid URL: ${url}`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new FetchSafeError(
      "URL_NOT_ALLOWED",
      `URL scheme '${parsed.protocol.replace(":", "")}' is not allowed; use http or https`,
    );
  }

  // --- 2. Resolve hostname and block private/loopback ranges ------------
  const hostname = parsed.hostname;
  let addresses: string[];
  try {
    addresses = await resolveHostname(hostname);
  } catch {
    throw new FetchSafeError(
      "FETCH_ERROR",
      `Could not resolve hostname: ${hostname}`,
    );
  }

  if (addresses.length === 0) {
    throw new FetchSafeError(
      "FETCH_ERROR",
      `No addresses found for hostname: ${hostname}`,
    );
  }

  for (const addr of addresses) {
    if (isBlockedAddress(addr)) {
      throw new FetchSafeError(
        "URL_NOT_ALLOWED",
        `URL resolves to a disallowed address (${addr}); private, loopback, and link-local addresses are not permitted`,
      );
    }
  }

  // --- 3. Fetch with timeout --------------------------------------------
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, { signal: controller.signal });
  } catch (err) {
    clearTimeout(timer);
    if (
      err instanceof Error &&
      (err.name === "AbortError" || err.message.includes("aborted"))
    ) {
      throw new FetchSafeError(
        "TIMEOUT",
        `Request timed out after ${TIMEOUT_MS / 1000} seconds`,
      );
    }
    throw new FetchSafeError(
      "FETCH_ERROR",
      `Network error: ${err instanceof Error ? err.message : String(err)}`,
    );
  } finally {
    clearTimeout(timer);
  }

  // --- 4. Check Content-Length header -----------------------------------
  const contentLength = response.headers.get("content-length");
  if (contentLength !== null) {
    const declared = parseInt(contentLength, 10);
    if (!isNaN(declared) && declared > MAX_BYTES) {
      throw new FetchSafeError(
        "SIZE_EXCEEDED",
        `Response Content-Length (${declared} bytes) exceeds the 2 MB limit`,
      );
    }
  }

  // --- 5. Stream body with size cap ------------------------------------
  if (!response.body) {
    return "";
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_BYTES) {
        reader.cancel().catch(() => {
          // best-effort cancel; ignore errors
        });
        throw new FetchSafeError(
          "SIZE_EXCEEDED",
          `Response body exceeds the 2 MB limit`,
        );
      }
      chunks.push(value);
    }
  } finally {
    // Ensure the reader is released even on error (except SIZE_EXCEEDED which
    // already called cancel above)
    try {
      reader.releaseLock();
    } catch {
      // already released
    }
  }

  // Decode the concatenated chunks as UTF-8
  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder().decode(combined);
}
