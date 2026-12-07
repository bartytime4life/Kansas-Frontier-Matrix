export type SatelliteImageState = "idle" | "loading" | "loaded" | "partial";

/** MapLibre emits raster tile success without a sourceDataType. Metadata and
 * source-idle events can precede imagery, so only a genuinely loaded tile can
 * establish that some source imagery arrived. This never asserts full coverage. */
export function satelliteImageStateAfterData(
  previous: SatelliteImageState,
  sourceId: string,
  event: Readonly<{ sourceId?: string; tile?: { state?: string } }>,
): SatelliteImageState {
  if (previous === "partial" || event.sourceId !== sourceId || event.tile?.state !== "loaded") return previous;
  return "loaded";
}
