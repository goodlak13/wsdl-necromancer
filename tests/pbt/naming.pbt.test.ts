/**
 * Property-based tests for src/core/naming.ts
 *
 * Uses fast-check to verify invariants across arbitrary inputs.
 * Integration standards: integration-standards.md § Naming
 *
 * Properties:
 *  PBT-N1  toToolName output always matches ^[a-z_][a-z0-9_]*$
 *  PBT-N2  toToolName output is never empty
 *  PBT-N3  toToolName output length ≤ 64 (MCP tool name limit)
 *  PBT-N4  toFullToolName output matches ^[a-zA-Z0-9_-]{1,64}$ (integration-standards)
 *  PBT-N5  deduplicateToolNames output has no duplicates
 *  PBT-N6  deduplicateToolNames preserves length
 *  PBT-N7  toKebabCase output contains only lowercase alphanumeric chars and hyphens
 *  PBT-N8  toCamelCase output contains only alphanumeric chars (no separators)
 */

import { describe, it } from "vitest";
import * as fc from "fast-check";
import {
  toToolName,
  toFullToolName,
  deduplicateToolNames,
  toKebabCase,
  toCamelCase,
} from "@/core/naming";

// ---------------------------------------------------------------------------
// PBT-N1, PBT-N2, PBT-N3 — toToolName invariants
// ---------------------------------------------------------------------------

describe("PBT-N1 — toToolName output matches ^[a-z_][a-z0-9_]*$", () => {
  it("holds for arbitrary string inputs", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const result = toToolName(input);
        return /^[a-z_][a-z0-9_]*$/.test(result);
      }),
      { numRuns: 1000 },
    );
  });
});

describe("PBT-N2 — toToolName output is never empty", () => {
  it("holds for arbitrary string inputs", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        return toToolName(input).length > 0;
      }),
      { numRuns: 1000 },
    );
  });
});

describe("PBT-N3 — toToolName output length ≤ 64", () => {
  it("holds for arbitrary string inputs", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        return toToolName(input).length <= 64;
      }),
      { numRuns: 1000 },
    );
  });
});

// ---------------------------------------------------------------------------
// PBT-N4 — toFullToolName output matches integration-standards pattern
// ---------------------------------------------------------------------------

describe("PBT-N4 — toFullToolName output matches ^[a-zA-Z0-9_-]{1,64}$", () => {
  it("holds for arbitrary service and operation name inputs", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (svc, op) => {
        const result = toFullToolName(svc, op);
        return /^[a-zA-Z0-9_-]{1,64}$/.test(result);
      }),
      { numRuns: 500 },
    );
  });
});

// ---------------------------------------------------------------------------
// PBT-N5, PBT-N6 — deduplicateToolNames invariants
// ---------------------------------------------------------------------------

describe("PBT-N5 — deduplicateToolNames output has no duplicates", () => {
  it("holds for arbitrary arrays of strings", () => {
    fc.assert(
      fc.property(fc.array(fc.string({ maxLength: 20 })), (names) => {
        const result = deduplicateToolNames(names);
        return new Set(result).size === result.length;
      }),
      { numRuns: 500 },
    );
  });
});

describe("PBT-N6 — deduplicateToolNames preserves array length", () => {
  it("holds for arbitrary arrays of strings", () => {
    fc.assert(
      fc.property(fc.array(fc.string({ maxLength: 20 })), (names) => {
        return deduplicateToolNames(names).length === names.length;
      }),
      { numRuns: 500 },
    );
  });
});

// ---------------------------------------------------------------------------
// PBT-N7 — toKebabCase output contains only [a-z0-9-] or is empty
// ---------------------------------------------------------------------------

describe("PBT-N7 — toKebabCase output contains only lowercase alphanumeric chars and hyphens", () => {
  it("holds for arbitrary string inputs", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const result = toKebabCase(input);
        return result === "" || /^[a-z0-9-]+$/.test(result);
      }),
      { numRuns: 1000 },
    );
  });
});

// ---------------------------------------------------------------------------
// PBT-N8 — toCamelCase output contains only alphanumeric chars or is empty
// ---------------------------------------------------------------------------

describe("PBT-N8 — toCamelCase output contains only alphanumeric chars", () => {
  it("holds for arbitrary string inputs", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const result = toCamelCase(input);
        return result === "" || /^[a-zA-Z0-9]+$/.test(result);
      }),
      { numRuns: 1000 },
    );
  });
});
