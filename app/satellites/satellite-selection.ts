import { canonicalSatelliteTime, satelliteDefaultTime, type SatelliteLibraryLayer } from "../satellite-library";

export type SatelliteTimeRequest = Readonly<{
  time: string;
  origin: "shared" | "layer" | "refresh";
  previousPeriod?: SatelliteLibraryLayer["period"];
}>;
const periodNames: Record<SatelliteLibraryLayer["period"], string> = { daily: "daily data day", subdaily: "subdaily scan", composite: "composite period", monthly: "monthly period", annual: "annual period" };

/** Retention means the exact advertised UTC token, never a nearby observation
 * or an assertion that two products describe the same observation window. */
export function selectSatellitePeriod(layer: SatelliteLibraryLayer, times: readonly string[], request: SatelliteTimeRequest | null, now = Date.now()) {
  if (request && canonicalSatelliteTime(request.time) === request.time && times.includes(request.time)) {
    const changedPeriod = request.origin === "layer" && request.previousPeriod && request.previousPeriod !== layer.period;
    return { time: request.time, retained: true, note: changedPeriod ? `Kept the exact date. Period changes from ${periodNames[request.previousPeriod!]} to ${periodNames[layer.period]}; observation windows differ.` : "" };
  }
  const note = !request ? "" : request.origin === "shared"
    ? "The shared URL date is not advertised for this layer. Showing its default period."
    : request.origin === "layer"
      ? "The previous layer’s date is not advertised for this layer. Showing its default period."
      : "The selected date is no longer advertised after this catalog check. Showing the default period.";
  return { time: satelliteDefaultTime(layer, times, now), retained: false, note };
}
