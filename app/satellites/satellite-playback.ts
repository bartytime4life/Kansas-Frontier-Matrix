import { canonicalSatelliteTime, SATELLITE_LIBRARY_MAX_TIMES } from "../satellite-library";

export const SATELLITE_PLAYBACK_COUNTS = Object.freeze([6, 12, 24] as const);
export const SATELLITE_PLAYBACK_HOLD_MS = 2_000;
const EMPTY: readonly string[] = Object.freeze([]);

/** A finite snapshot through the selected provider period. Gaps remain gaps;
 * neighboring frames do not imply equal elapsed time or interpolated data. */
export function satellitePlaybackPeriods(times: readonly string[], throughTime: string, count = 12): readonly string[] {
  if (!SATELLITE_PLAYBACK_COUNTS.some(option => option === count) || !times.length || times.length > SATELLITE_LIBRARY_MAX_TIMES
    || !times.every((time, index) => canonicalSatelliteTime(time) === time && (!index || time > times[index - 1]))) return EMPTY;
  const end = times.indexOf(throughTime) + 1;
  if (!end) return EMPTY;
  return Object.freeze(times.slice(Math.max(0, end - count), end));
}
