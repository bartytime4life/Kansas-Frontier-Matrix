import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const marker = "KFM_MAPLIBRE_OBSERVATIONS ";

/** Reconstruct a report from raw or GitHub-timestamped Node TAP output. */
export function extractBrowserObservations(log) {
  const lines = log.split(/\r?\n/).map(line => line.replace(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z /, ""));
  const starts = lines.flatMap((line, i) => line.startsWith(marker) || line.startsWith("# " + marker) ? [i] : []);
  if (starts.length !== 1) throw new Error("Expected exactly one browser observation packet");
  let index = starts[0];
  const tap = lines[index].startsWith("# ");
  let encoded = (tap ? lines[index].slice(2) : lines[index]).slice(marker.length);
  let packet;
  for (;;) {
    try {
      // Concatenate before unescaping: an escape can straddle TAP's chunk boundary.
      packet = JSON.parse(tap ? encoded.replace(/\\([\\#])/g, "$1") : encoded);
      break;
    } catch {
      const continuation = lines[++index];
      if (!tap || !continuation?.startsWith("# ")) throw new Error("Truncated or malformed browser observation packet");
      encoded += continuation.slice(2);
    }
  }
  if (typeof packet?.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(packet.sha256)
      || packet?.report?.profile !== "kfm.maplibre.browser-runtime-observations.v1") {
    throw new Error("Unsupported browser observation packet");
  }
  const bytes = JSON.stringify(packet.report, null, 2) + "\n";
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (sha256 !== packet.sha256) throw new Error("Browser observation checksum mismatch");
  return { report: packet.report, sha256, bytes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [logPath, outputPath, ...extra] = process.argv.slice(2);
  if (!logPath || !outputPath || extra.length) throw new Error("Usage: node browser-report.mjs job.log report.json");
  const extracted = extractBrowserObservations(await readFile(logPath, "utf8"));
  try {
    await writeFile(outputPath, extracted.bytes, { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    if (await readFile(outputPath, "utf8") !== extracted.bytes) throw new Error("Existing output differs from the verified report");
  }
  console.log(JSON.stringify({ output: outputPath, sha256: extracted.sha256,
    commit: extracted.report.source?.commit, cases: extracted.report.cases?.length }));
}
