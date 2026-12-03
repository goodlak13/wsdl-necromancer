/**
 * apigee/zip.ts — packs a Map<filepath, content> into a zip Buffer.
 *
 * Requirements: 5.1
 *
 * Uses JSZip (already in package.json dependencies).
 */

import JSZip from "jszip";

/**
 * Pack a filepath → content map into a zip archive and return it as a Buffer.
 *
 * File order inside the zip is deterministic — entries are added in the
 * iteration order of the Map (which is insertion order in JavaScript).
 * The caller (index.ts) must insert entries in a stable order.
 */
export async function packToZip(files: Map<string, string>): Promise<Buffer> {
  const zip = new JSZip();

  for (const [filePath, content] of Array.from(files)) {
    zip.file(filePath, content);
  }

  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  return buffer;
}
