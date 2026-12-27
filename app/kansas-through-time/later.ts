import type { TimeData, TimeLayerId } from "../kansas-through-time";

/** Tables the opening picture and the stories do not need. They follow in one file once the page is up. */
export const LATER = ["rain", "wheat", "corn", "cattle", "groundwater", "growth", "older", "olderMore", "poverty", "jobs", "homes", "uninsured"] as const satisfies readonly (keyof TimeData)[];
export type LaterFigures = Pick<TimeData, (typeof LATER)[number]>;
export const LATER_HREF = "/kansas-through-time/figures";
export const comesLater = (layer: TimeLayerId) => (LATER as readonly string[]).includes(layer);

/** The page's own data with those tables left empty, and the tables themselves. */
export function splitFigures(data: TimeData): { now: TimeData; later: LaterFigures } {
  const now: TimeData = { ...data }, later: Partial<Record<keyof TimeData, unknown>> = {};
  for (const key of LATER) { later[key] = data[key]; (now as Record<string, unknown>)[key] = {}; }
  return { now, later: later as LaterFigures };
}
