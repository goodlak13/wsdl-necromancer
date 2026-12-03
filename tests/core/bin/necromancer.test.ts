/**
 * Tests for bin/necromancer.ts CLI entry point.
 *
 * Requirements: 3.5
 *
 * These tests verify:
 * - The module exports a `main` function
 * - `main` exits 1 and prints usage when invoked with no arguments
 * - `main` exits 1 when invoked with "mcp" but no URL
 * - `main` exits 1 when the WSDL fetch fails (non-network test via invalid URL)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Collect stderr writes during a test. */
function captureStderr(): { output: string[]; restore: () => void } {
  const output: string[] = [];
  const original = process.stderr.write.bind(process.stderr);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (process.stderr as any).write = (chunk: unknown) => {
    output.push(String(chunk));
    return true;
  };
  return {
    output,
    restore: () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (process.stderr as any).write = original;
    },
  };
}

// ---------------------------------------------------------------------------
// Module import
// ---------------------------------------------------------------------------

describe("bin/necromancer.ts module", () => {
  it("exports a main function", async () => {
    const mod = await import("../../../bin/necromancer.js");
    expect(typeof mod.main).toBe("function");
  });
});

// ---------------------------------------------------------------------------
// main() — argument validation
// ---------------------------------------------------------------------------

describe("main() — argument validation", () => {
  let exitSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    // Prevent process.exit from actually terminating the test runner
    exitSpy = vi.spyOn(process, "exit").mockImplementation((_code?: string | number | null) => {
      throw new Error(`process.exit(${_code})`);
    });
  });

  afterEach(() => {
    exitSpy.mockRestore();
  });

  it("exits 1 and prints usage when called with no arguments", async () => {
    const { main } = await import("../../../bin/necromancer.js");
    const capture = captureStderr();

    await expect(main([])).rejects.toThrow("process.exit(1)");

    capture.restore();
    expect(exitSpy).toHaveBeenCalledWith(1);
    const combined = capture.output.join("");
    expect(combined).toMatch(/Usage/i);
  });

  it("exits 1 and prints usage when called with an unknown command", async () => {
    const { main } = await import("../../../bin/necromancer.js");
    const capture = captureStderr();

    await expect(main(["serve"])).rejects.toThrow("process.exit(1)");

    capture.restore();
    expect(exitSpy).toHaveBeenCalledWith(1);
    const combined = capture.output.join("");
    expect(combined).toMatch(/Usage/i);
  });

  it("exits 1 and prints an error when 'mcp' is given without a URL", async () => {
    const { main } = await import("../../../bin/necromancer.js");
    const capture = captureStderr();

    await expect(main(["mcp"])).rejects.toThrow("process.exit(1)");

    capture.restore();
    expect(exitSpy).toHaveBeenCalledWith(1);
    const combined = capture.output.join("");
    expect(combined).toMatch(/missing/i);
  });

  it("exits 1 when given a non-http(s) URL", async () => {
    const { main } = await import("../../../bin/necromancer.js");
    const capture = captureStderr();

    // fetchSafe will reject ftp:// — this tests the full error path without
    // making any real network request.
    await expect(main(["mcp", "ftp://example.com/service.wsdl"])).rejects.toThrow(
      "process.exit(1)",
    );

    capture.restore();
    expect(exitSpy).toHaveBeenCalledWith(1);
    const combined = capture.output.join("");
    expect(combined).toMatch(/Error/i);
  });
});
