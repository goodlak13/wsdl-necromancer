/**
 * apigee/index.ts — main entry point for the Apigee bundle generator.
 *
 * Requirements: 5.1–5.4
 *
 * Returns a Map<filepath, content> containing every file in the bundle,
 * ordered deterministically so that the zip is reproducible.
 *
 * Layout:
 *   apiproxy/<service>-v1.xml
 *   apiproxy/proxies/default.xml
 *   apiproxy/targets/default.xml
 *   apiproxy/policies/SA-SpikeArrest.xml
 *   apiproxy/policies/XJ-Response.xml
 *   apiproxy/policies/JS-Unwrap.xml
 *   apiproxy/policies/RF-SoapFault.xml
 *   apiproxy/policies/EV-<Op>.xml          (one per operation, sorted)
 *   apiproxy/policies/AM-<Op>-Envelope.xml (one per operation, sorted)
 *   apiproxy/policies/JS-Build-<Op>.xml    (only for deep-nested operations)
 *   apiproxy/resources/jsc/unwrap.js
 *   apiproxy/resources/jsc/build-<op>.js   (only for deep-nested operations)
 */

import type { ServiceIR } from "@/core/ir/types";
import { makeDescriptor, descriptorFilename } from "./descriptor";
import { makeProxyDefault } from "./proxy";
import { makeTargetDefault } from "./target";
import {
  makeExtractVariables,
  makeAssignMessage,
  makeXmlToJson,
  makeJsUnwrap,
  makeRaiseFault,
  makeSpikeArrest,
  makeJsBuild,
  needsJsBuild,
} from "./policies";
import { UNWRAP_JS, buildJsForOperation } from "./resources";

export { packToZip } from "./zip";

/**
 * Generate the full Apigee proxy bundle for a ServiceIR.
 *
 * Returns a Map of `filepath → content` suitable for passing to `packToZip`.
 * Keys always use forward slashes.  Determinism is guaranteed by sorting
 * operations (the IR already sorts by name) and using a fixed insertion order.
 */
export function toApigeeBundle(ir: ServiceIR): Map<string, string> {
  const files = new Map<string, string>();
  const base = "apiproxy";

  // --- Top-level descriptor ---
  files.set(`${base}/${descriptorFilename(ir)}`, makeDescriptor(ir));

  // --- Proxy and target endpoints ---
  files.set(`${base}/proxies/default.xml`, makeProxyDefault(ir));
  files.set(`${base}/targets/default.xml`, makeTargetDefault(ir));

  // --- Shared policies (order is stable and deterministic) ---
  files.set(
    `${base}/policies/SA-SpikeArrest.xml`,
    makeSpikeArrest(),
  );
  files.set(`${base}/policies/XJ-Response.xml`, makeXmlToJson());
  files.set(`${base}/policies/JS-Unwrap.xml`, makeJsUnwrap());
  files.set(`${base}/policies/RF-SoapFault.xml`, makeRaiseFault());

  // --- Per-operation policies (operations are already sorted by name) ---
  for (const op of ir.operations) {
    files.set(
      `${base}/policies/EV-${op.name}.xml`,
      makeExtractVariables(op),
    );
    files.set(
      `${base}/policies/AM-${op.name}-Envelope.xml`,
      makeAssignMessage(op, ir),
    );
    if (needsJsBuild(op)) {
      files.set(
        `${base}/policies/JS-Build-${op.name}.xml`,
        makeJsBuild(op),
      );
    }
  }

  // --- JavaScript resources ---
  files.set(`${base}/resources/jsc/unwrap.js`, UNWRAP_JS);

  for (const op of ir.operations) {
    if (needsJsBuild(op)) {
      files.set(
        `${base}/resources/jsc/build-${op.name.toLowerCase()}.js`,
        buildJsForOperation(op),
      );
    }
  }

  return files;
}
