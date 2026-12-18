// Drawing helpers for the county boundary views that run in the browser. Kept apart from kansas-county-map.ts so
// client components can use them without bundling the statewide drawing a second time.
export type EraKind = "county" | "extinct" | "territory" | "noncounty";

/** The frame that holds today's state and every shape in force: wider before 1861, when Kansas Territory ran to the Rockies. */
export function eraViewBox(width: number, height: number, eras: readonly { box: [number, number, number, number] }[]) {
  let [x0, y0, x1, y1] = [0, 0, width, height];
  for (const { box } of eras) { x0 = Math.min(x0, box[0] - 6); y0 = Math.min(y0, box[1] - 6); x1 = Math.max(x1, box[2] + 6); y1 = Math.max(y1, box[3] + 6); }
  return `${x0} ${y0} ${x1 - x0} ${y1 - y0}`;
}

/** Counties only: the atlas's non-county areas are land, not counties, and never count as one. */
export const isCounty = (era: { kind: EraKind }) => era.kind !== "noncounty";

export const ERA_KIND_LABELS: Record<EraKind, string> = {
  county: "A county that still exists",
  extinct: "A county later dissolved or merged",
  territory: "A Kansas Territory county, now in Colorado",
  noncounty: "Not part of any county",
};
