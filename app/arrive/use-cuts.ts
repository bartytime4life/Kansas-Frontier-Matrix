"use client";

// The cuts through the ground: one packed file of drillers' logs, asked for only when somebody looks under Kansas.
import { useEffect, useMemo, useState } from "react";
import { drawn, type ArriveMap, type Town } from "../arrive-model";
import about from "./cuts.generated.json";
import { cutPicture, lineLatitude, lineY, LINES, readLine, validCuts, type CutLog, type Cuts } from "./cuts";

let reading: Promise<Cuts> | null = null;
async function load(): Promise<Cuts> {
  const response = await fetch(`/data/subsurface/cuts/cuts.json.gz?sha256=${about.sha256}`); if (!response.ok) throw new Error("The drillers' logs did not load.");
  const bytes = new Uint8Array(await response.arrayBuffer()), packed = bytes[0] === 0x1f && bytes[1] === 0x8b;
  // A host may already have unpacked the file on the way.
  const value: unknown = JSON.parse(await new Response(packed ? new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")) : bytes).text());
  if (!validCuts(value)) throw new Error("The drillers' logs could not be read."); return value;
}
/** The largest town within two miles of each line, for naming where it runs. */
export const townsOnLines = (towns: readonly Town[]) => Array.from({ length: LINES }, (_, line) => { const lat = lineLatitude(line), half = 1.5 / LINES; return towns.filter(town => (town[5] ?? 0) > 0 && Math.abs(town[4] - lat) <= half).reduce<Town | null>((best, town) => !best || town[5]! > best[5]! ? town : best, null)?.[0] ?? null; });

export function useCuts(on: boolean, map: ArriveMap | null, line: number) {
  const [cuts, setCuts] = useState<Cuts | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!on || cuts) return; let gone = false; reading ??= load();
    reading.then(value => { if (!gone) { setCuts(value); setFailed(false); } }).catch(() => { reading = null; if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [on, cuts]);
  const read = useMemo(() => { if (!on || !cuts) return null; const logs: readonly CutLog[] = readLine(cuts, line); return { logs, picture: cutPicture(logs) }; }, [on, cuts, line]), logs = read?.logs ?? null, picture = read?.picture ?? null;
  const cut = useMemo(() => on && map ? { y: lineY(map, line), picture } : null, [on, map, line, picture]);
  return { logs, cut, failed: failed && !cuts };
}

/** The line's deepest log inside one county, or null when none of its logs stands there. */
export function deepestIn(logs: readonly CutLog[], map: ArriveMap, fips: string): CutLog | null {
  const path = map.counties.find(county => county.fips === fips)?.path, pen = document.createElement("canvas").getContext("2d"); if (!path || !pen) return null; const shape = new Path2D(path);
  return logs.filter(log => pen.isPointInPath(shape, ...drawn(map, log.lon, log.lat))).reduce<CutLog | null>((best, log) => !best || log.depth > best.depth ? log : best, null);
}
