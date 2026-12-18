// Derived display data only. Callers supply an already validated, single-site,
// single-epoch ISS series. No retrieval, authority decision or clock mutation.
export interface IssSample {
  utcMs: number;
  elevationDeg: number;
  solarElevationDeg: number;
  sunlit: boolean;
}
interface Interval { firstMs: number; lastMs: number }
export interface IssPass extends Interval {
  peakMs: number;
  peakDeg: number;
  lighting: Interval[];
}

export function summarizeIssPasses(samples: readonly IssSample[]): IssPass[] {
  if (!Array.isArray(samples) || !samples.length) throw new RangeError("Missing ISS series");
  const passes: IssPass[] = [];
  let previous: number | undefined;
  let pass: IssPass | undefined;
  let match: Interval | undefined;
  for (const sample of samples) {
    if (!sample || !Number.isSafeInteger(sample.utcMs) || Math.abs(sample.utcMs) > 8.64e15
      || sample.utcMs % 1000 !== 0 || typeof sample.sunlit !== "boolean"
      || ![sample.elevationDeg, sample.solarElevationDeg].every(angle => Number.isFinite(angle) && Math.abs(angle) <= 90))
      throw new RangeError("Invalid ISS sample");
    const { utcMs, elevationDeg } = sample;
    if (previous !== undefined && utcMs - previous !== 1000)
      throw new RangeError("ISS samples must be consecutive UTC seconds");
    previous = utcMs;
    if (elevationDeg < 10) {
      pass = undefined;
      match = undefined;
      continue;
    }
    if (!pass) {
      pass = { firstMs: utcMs, lastMs: utcMs, peakMs: utcMs, peakDeg: elevationDeg, lighting: [] };
      passes.push(pass);
    }
    pass.lastMs = utcMs;
    if (elevationDeg > pass.peakDeg) {
      pass.peakDeg = elevationDeg;
      pass.peakMs = utcMs;
    }
    if (sample.sunlit && sample.solarElevationDeg <= -6) {
      if (!match) {
        match = { firstMs: utcMs, lastMs: utcMs };
        pass.lighting.push(match);
      }
      match.lastMs = utcMs;
    } else match = undefined;
  }
  return passes;
}
