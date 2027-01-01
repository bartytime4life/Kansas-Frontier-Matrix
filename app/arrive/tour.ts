// "Show me around": five views of the model, each one a place the model's own address can name. Nothing here plays by
// itself. The visitor presses Next, and may leave at any stop and stay where they are. Pure, so it can be tested.
import type { Shown } from "./model-address";

/** Shown at the county stop when this browser has no county of its own kept: Sedgwick. */
export const TOUR_COUNTY = "20173";
export type Stop = Readonly<{ say: string; to: Pick<Shown, "topic" | "shown" | "year">; /** A county is chosen here, and brought closer where the land can turn. */ county?: true }>;
export const TOUR: readonly Stop[] = [
  { say: "Wells in the west have fallen since the 1960s. Press Play to watch.", to: { topic: "water", shown: "levels", year: null } },
  { say: "Every tornado recorded in 2007. The thick red line struck Greensburg.", to: { topic: "weather", shown: "tornadoes", year: 2007 } },
  { say: "One county, close up, with its towns and rivers named.", to: { topic: "water", shown: "now", year: null }, county: true },
  { say: "The ground as drillers wrote it down. The handle moves the cut north and south.", to: { topic: "ground", shown: "cut", year: null } },
  { say: "Right now: the last hour of radar, the wind and any alerts.", to: { topic: "weather", shown: "now", year: null } },
];
