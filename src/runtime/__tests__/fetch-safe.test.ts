/**
 * Unit tests for src/runtime/fetch-safe.ts
 *
 * Requirements: 1.1 (timeout, size cap), 1.3 (SSRF / scheme checks)
 *
 * All tests mock fetch and dns resolution — no real network calls are made.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetchSafe, FetchSafeError, resolveHostname } from "@/runtime/fetch-safe";
import dns from "dns/promises";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a minimal Response whose body is the given string. */
function makeResponse(
  body: string,
  options: { contentLength?: number; status?: number } = {},
): Response {
  const headers = new Headers();
  if (options.contentLength !== undefined) {
    headers.set("content-length", String(options.contentLength));
  }
  return new Response(body, {
    status: options.status ?? 200,
    headers,
  });
}

/** Build a Response whose ReadableStream emits the provided Uint8Array chunks. */
function makeStreamedResponse(
  chunks: Uint8Array[],
  options: { contentLength?: number } = {},
): Response {
  const headers = new Headers();
  if (options.contentLength !== undefined) {
    headers.set("content-length", String(options.contentLength));
  }

  let idx = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (idx < chunks.length) {
        controller.enqueue(chunks[idx++]);
      } else {
        controller.close();
      }
    },
  });

  return new Response(stream, { status: 200, headers });
}

// ---------------------------------------------------------------------------
// Setup — mock dns.lookup to avoid any real DNS calls by default
// ---------------------------------------------------------------------------

beforeEach(() => {
  // Default: resolve to a safe external IP so scheme/SSRF tests can focus on
  // what they test. Individual tests that need SSRF scenarios override this.
  vi.spyOn(dns, "lookup").mockResolvedValue([
    { address: "93.184.216.34", family: 4 },
  ] as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// 1. Scheme validation
// ---------------------------------------------------------------------------

describe("scheme validation", () => {
  it("rejects file:// scheme with URL_NOT_ALLOWED", async () => {
    await expect(fetchSafe("file:///etc/passwd")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("rejects ftp:// scheme with URL_NOT_ALLOWED", async () => {
    await expect(fetchSafe("ftp://example.com/wsdl")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("rejects data: scheme with URL_NOT_ALLOWED", async () => {
    await expect(fetchSafe("data:text/plain,hello")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("throws FetchSafeError for a completely invalid URL", async () => {
    await expect(fetchSafe("not-a-url")).rejects.toBeInstanceOf(FetchSafeError);
  });

  it("scheme error message mentions 'http or https'", async () => {
    await expect(fetchSafe("ftp://example.com")).rejects.toMatchObject({
      message: expect.stringContaining("http or https"),
    });
  });
});

// ---------------------------------------------------------------------------
// 2. SSRF / IP blocking
// ---------------------------------------------------------------------------

describe("SSRF blocking — IPv4", () => {
  function mockDns(address: string) {
    vi.spyOn(dns, "lookup").mockResolvedValue([
      { address, family: 4 },
    ] as never);
  }

  it("blocks 127.0.0.1 (loopback)", async () => {
    mockDns("127.0.0.1");
    await expect(fetchSafe("http://localhost/wsdl")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("blocks 127.255.255.255 (loopback range boundary)", async () => {
    mockDns("127.255.255.255");
    await expect(fetchSafe("http://anything/")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("blocks 10.0.0.1 (private class A)", async () => {
    mockDns("10.0.0.1");
    await expect(fetchSafe("http://internal/wsdl")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("blocks 10.255.255.255 (private class A boundary)", async () => {
    mockDns("10.255.255.255");
    await expect(fetchSafe("http://internal/")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("blocks 172.16.0.1 (private class B start)", async () => {
    mockDns("172.16.0.1");
    await expect(fetchSafe("http://internal/")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("blocks 172.31.255.255 (private class B end)", async () => {
    mockDns("172.31.255.255");
    await expect(fetchSafe("http://internal/")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("does NOT block 172.32.0.1 (outside private class B)", async () => {
    mockDns("172.32.0.1");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(makeResponse("<wsdl/>"));
    await expect(fetchSafe("http://example.com/")).resolves.toBe("<wsdl/>");
  });

  it("blocks 192.168.1.1 (private class C)", async () => {
    mockDns("192.168.1.1");
    await expect(fetchSafe("http://router/")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("blocks 192.168.255.255 (private class C boundary)", async () => {
    mockDns("192.168.255.255");
    await expect(fetchSafe("http://router/")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("blocks 169.254.1.1 (link-local)", async () => {
    mockDns("169.254.1.1");
    await expect(fetchSafe("http://link-local/")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("blocks 169.254.169.254 (AWS metadata endpoint)", async () => {
    mockDns("169.254.169.254");
    await expect(fetchSafe("http://169.254.169.254/latest/meta-data")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("error message mentions the blocked address", async () => {
    mockDns("127.0.0.1");
    await expect(fetchSafe("http://localhost/")).rejects.toMatchObject({
      message: expect.stringContaining("127.0.0.1"),
    });
  });
});

describe("SSRF blocking — IPv6", () => {
  function mockDns6(address: string) {
    vi.spyOn(dns, "lookup").mockResolvedValue([
      { address, family: 6 },
    ] as never);
  }

  it("blocks ::1 (loopback)", async () => {
    mockDns6("::1");
    await expect(fetchSafe("http://[::1]/")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("blocks fe80::1 (link-local)", async () => {
    mockDns6("fe80::1");
    await expect(fetchSafe("http://host/")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("blocks fe80::1%eth0 (link-local with zone ID)", async () => {
    mockDns6("fe80::1%eth0");
    await expect(fetchSafe("http://host/")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("blocks fc00::1 (ULA / private)", async () => {
    mockDns6("fc00::1");
    await expect(fetchSafe("http://host/")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });

  it("blocks fd00::1 (ULA / private fc00::/7 range)", async () => {
    mockDns6("fd00::1");
    await expect(fetchSafe("http://host/")).rejects.toMatchObject({
      code: "URL_NOT_ALLOWED",
    });
  });
});

// ---------------------------------------------------------------------------
// 3. Successful fetch
// ---------------------------------------------------------------------------

describe("successful fetch", () => {
  it("returns the response body as a string", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(makeResponse("<wsdl/>"));
    const result = await fetchSafe("http://example.com/service.wsdl");
    expect(result).toBe("<wsdl/>");
  });

  it("returns an empty string for an empty body", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(makeResponse(""));
    const result = await fetchSafe("http://example.com/service.wsdl");
    expect(result).toBe("");
  });

  it("accepts https:// scheme", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(makeResponse("<data/>"));
    const result = await fetchSafe("https://example.com/service.wsdl");
    expect(result).toBe("<data/>");
  });
});

// ---------------------------------------------------------------------------
// 4. Timeout
// ---------------------------------------------------------------------------

describe("timeout", () => {
  it("throws TIMEOUT error when fetch is aborted", async () => {
    // Mock fetch: return a promise that only rejects when the AbortSignal fires.
    // We track the reject callback so we can dismiss the promise cleanly after
    // the test, preventing an unhandled-rejection warning from escaping.
    let externalReject!: (err: Error) => void;

    vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
      const signal = init?.signal as AbortSignal | undefined;
      const p = new Promise<Response>((_resolve, reject) => {
        externalReject = reject;
        const fireAbort = () => {
          const err = new Error("The operation was aborted.");
          err.name = "AbortError";
          reject(err);
        };
        if (signal?.aborted) {
          fireAbort();
        } else {
          signal?.addEventListener("abort", fireAbort, { once: true });
        }
      });
      // Suppress unhandled-rejection before it leaks out of this test
      p.catch(() => {});
      return p;
    });

    vi.useFakeTimers();
    try {
      const promise = fetchSafe("http://example.com/slow.wsdl");
      // Suppress the rejection on the fetchSafe promise too while timers tick
      promise.catch(() => {});
      await vi.advanceTimersByTimeAsync(10_001);
      await expect(promise).rejects.toMatchObject({ code: "TIMEOUT" });
    } finally {
      vi.useRealTimers();
    }
  }, 15_000);
});

// ---------------------------------------------------------------------------
// 5. Size cap — Content-Length header
// ---------------------------------------------------------------------------

describe("Content-Length size cap", () => {
  it("throws SIZE_EXCEEDED when Content-Length exceeds 2 MB", async () => {
    const twoMbPlusOne = 2 * 1024 * 1024 + 1;
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      makeResponse("x", { contentLength: twoMbPlusOne }),
    );
    await expect(fetchSafe("http://example.com/huge.wsdl")).rejects.toMatchObject({
      code: "SIZE_EXCEEDED",
    });
  });

  it("does NOT throw when Content-Length is exactly 2 MB", async () => {
    const twoMb = 2 * 1024 * 1024;
    // Body must actually be small so the stream doesn't trigger SIZE_EXCEEDED
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      makeResponse("<small/>", { contentLength: twoMb }),
    );
    await expect(
      fetchSafe("http://example.com/exactly2mb.wsdl"),
    ).resolves.toBe("<small/>");
  });

  it("does NOT throw when Content-Length is below 2 MB", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      makeResponse("<ok/>", { contentLength: 1024 }),
    );
    await expect(fetchSafe("http://example.com/small.wsdl")).resolves.toBe("<ok/>");
  });
});

// ---------------------------------------------------------------------------
// 6. Size cap — streamed body
// ---------------------------------------------------------------------------

describe("streamed body size cap", () => {
  it("throws SIZE_EXCEEDED when streamed body exceeds 2 MB", async () => {
    const halfMb = 512 * 1024;
    // Five chunks of 512 KB = 2.5 MB total — exceeds the 2 MB cap
    const chunks = Array.from({ length: 5 }, () => new Uint8Array(halfMb).fill(65));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(makeStreamedResponse(chunks));
    await expect(fetchSafe("http://example.com/big.wsdl")).rejects.toMatchObject({
      code: "SIZE_EXCEEDED",
    });
  });

  it("does NOT throw SIZE_EXCEEDED when streamed body is exactly 2 MB", async () => {
    const twoMb = 2 * 1024 * 1024;
    const chunk = new Uint8Array(twoMb).fill(65); // 'A' x 2 MB
    vi.spyOn(globalThis, "fetch").mockResolvedValue(makeStreamedResponse([chunk]));
    const result = await fetchSafe("http://example.com/exactly2mb.wsdl");
    expect(result).toHaveLength(twoMb);
  });
});

// ---------------------------------------------------------------------------
// 7. DNS resolution failure
// ---------------------------------------------------------------------------

describe("DNS resolution failure", () => {
  it("throws FETCH_ERROR when DNS lookup fails", async () => {
    vi.spyOn(dns, "lookup").mockRejectedValue(new Error("ENOTFOUND"));
    await expect(fetchSafe("http://no-such-host.example/")).rejects.toMatchObject({
      code: "FETCH_ERROR",
    });
  });
});

// ---------------------------------------------------------------------------
// 8. FetchSafeError properties
// ---------------------------------------------------------------------------

describe("FetchSafeError", () => {
  it("has name 'FetchSafeError'", () => {
    const err = new FetchSafeError("URL_NOT_ALLOWED", "test");
    expect(err.name).toBe("FetchSafeError");
  });

  it("exposes the code property", () => {
    const err = new FetchSafeError("TIMEOUT", "timed out");
    expect(err.code).toBe("TIMEOUT");
  });

  it("is an instance of Error", () => {
    const err = new FetchSafeError("FETCH_ERROR", "network");
    expect(err).toBeInstanceOf(Error);
  });
});
