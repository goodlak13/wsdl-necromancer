/**
 * Golden snapshot tests for src/generators/apigee/
 *
 * Requirements: 5.1–5.4, 8.2
 *
 * For each fixture WSDL:
 *   1. Parse the WSDL into a ServiceIR.
 *   2. Generate the bundle Map via toApigeeBundle().
 *   3. Snapshot every significant file (descriptor, proxy, target, all policies).
 *   4. Verify the zip round-trips (no error) — Requirement 5.1.
 *
 * Run `vitest run --update-snapshots` to regenerate snapshots after intentional
 * output changes.
 */

import { readFileSync } from "fs";
import path from "path";
import { describe, it, expect } from "vitest";
import { parseWsdl } from "@/core/wsdl/parse";
import { toApigeeBundle, packToZip } from "@/generators/apigee/index";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const FIXTURES_DIR = path.resolve(import.meta.dirname, "../../fixtures/wsdl");

function loadFixture(filename: string): string {
  return readFileSync(path.join(FIXTURES_DIR, filename), "utf-8");
}

/**
 * Snapshot all files in the bundle map.
 * Determinism check: generating twice must produce identical Maps.
 */
function snapshotBundle(label: string, wsdlFilename: string): void {
  describe(`golden snapshot — ${label}`, () => {
    const ir = parseWsdl(loadFixture(wsdlFilename));
    const bundle = toApigeeBundle(ir);

    // Snapshot every file in the bundle
    for (const [filepath, content] of bundle) {
      it(`${filepath} matches snapshot`, () => {
        expect(content).toMatchSnapshot();
      });
    }

    // Verify zip creation succeeds (Requirement 5.1)
    it("zip can be created without error", async () => {
      const buf = await packToZip(bundle);
      expect(buf).toBeInstanceOf(Buffer);
      expect(buf.length).toBeGreaterThan(0);
    });

    // Determinism: two calls produce identical Maps (testing.md PBT #4)
    it("output is deterministic", () => {
      const bundle2 = toApigeeBundle(ir);
      expect([...bundle.keys()]).toEqual([...bundle2.keys()]);
      for (const [key, value] of bundle) {
        expect(bundle2.get(key)).toBe(value);
      }
    });

    // Required files must be present (Requirement 5.1)
    it("contains all required structural files", () => {
      const keys = [...bundle.keys()];
      // Descriptor
      expect(keys.some((k) => k.match(/apiproxy\/.*-v1\.xml$/))).toBe(true);
      // Proxy and target
      expect(keys).toContain("apiproxy/proxies/default.xml");
      expect(keys).toContain("apiproxy/targets/default.xml");
      // Shared policies
      expect(keys).toContain("apiproxy/policies/SA-SpikeArrest.xml");
      expect(keys).toContain("apiproxy/policies/XJ-Response.xml");
      expect(keys).toContain("apiproxy/policies/JS-Unwrap.xml");
      expect(keys).toContain("apiproxy/policies/RF-SoapFault.xml");
      // JS resource
      expect(keys).toContain("apiproxy/resources/jsc/unwrap.js");
    });

    // Per-operation policies must exist for every operation (Requirement 5.2)
    it("contains EV and AM policies for every operation", () => {
      const keys = [...bundle.keys()];
      for (const op of ir.operations) {
        expect(keys).toContain(`apiproxy/policies/EV-${op.name}.xml`);
        expect(keys).toContain(
          `apiproxy/policies/AM-${op.name}-Envelope.xml`,
        );
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

snapshotBundle("Calculator.wsdl", "Calculator.wsdl");
snapshotBundle("NumberConversion.wsdl", "NumberConversion.wsdl");
snapshotBundle("CountryInfoService.wsdl", "CountryInfoService.wsdl");
