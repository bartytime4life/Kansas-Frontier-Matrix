"use client";
import { useMemo } from "react";
import type { FeatureCollection } from "geojson";
import { TURBINE_ERA_STOPS, turbineYearReading, turbineYears } from "./wind-turbines";

const eraColor = (year: number) => [...TURBINE_ERA_STOPS].reverse().find(stop => year >= stop.from)?.color ?? TURBINE_ERA_STOPS[0].color;

/** The start-year slider under the wind turbine layer, with one bar for each year's new turbines. */
export function WindTurbineYearControl({ data, year, onYear }: { data: FeatureCollection | null | undefined; year: number | null; onYear: (year: number | null) => void }) {
  const years = useMemo(() => turbineYears(data), [data]);
  if (!years) return null;
  const { first, last, perYear } = years, most = Math.max(...perYear), reading = turbineYearReading(years, year), shown = year ?? last;
  return <div className="turbine-years">
    <div className="turbine-years-bars" aria-hidden="true">{perYear.map((count, index) => <i key={first + index} title={`${first + index}: ${count.toLocaleString("en-US")}`} data-later={first + index > shown}
      style={{ height: count ? `${Math.max(4, count / most * 100)}%` : 0, background: eraColor(first + index) }} />)}</div>
    <label><span>Started by <b>{year ?? "any year"}</b></span>
      <input type="range" min={first} max={last} step={1} value={shown} aria-label="Wind turbine start year" aria-valuetext={reading.headline} onChange={event => onYear(Number(event.target.value))} /></label>
    <div className="turbine-years-ends"><span>{first}</span><button type="button" aria-pressed={year === null} onClick={() => onYear(null)}>Show all</button><span>{last}</span></div>
    <p role="status"><strong>{reading.headline}</strong><span>{reading.note}</span></p>
    <small>Utility-scale turbines only. Turbines found to be taken down are removed from the database, so earlier years can be missing some.</small>
  </div>;
}
