"use client";
// Parts of the category map tools that the map menu also needs before those tools download.
import type { CSSProperties } from "react";
import type { MapKey } from "./map-keys";

/**
 * Quarter-hour steps through the day for the time-of-day study. The last step
 * is 11:45 PM: a full fraction would be tomorrow's midnight, outside the day
 * the slider measures against.
 */
export const SUN_TIME_STEPS = 96;
/** Play the day restarts here once it has reached the end: 5:00 AM, before sunrise in every Kansas season. */
export const SUN_PLAY_RESTART_STEP = 20;

/** The day fraction of the next quarter-hour step, or null once the last step (11:45 PM) is reached. */
export function nextSunStep(dayFraction: number): number | null {
  const step = Math.min(SUN_TIME_STEPS - 1, Math.max(0, Math.floor((Number.isFinite(dayFraction) ? dayFraction : 0) * SUN_TIME_STEPS + 1e-9)));
  return step >= SUN_TIME_STEPS - 1 ? null : (step + 1) / SUN_TIME_STEPS;
}

/** Shared checked symbols for the map menu and category tools. */
export const renderMapKeys = (keys: readonly MapKey[]) => (
      <div>
      {keys.map(key => <section className="category-map-dock-legend category-map-dock-key" key={key.id} aria-label={`Key: ${key.title}`}>
      <strong>{key.title}</strong>
      {key.ramp && <div className="category-map-dock-key-ramp">
        <span className="category-map-dock-key-ramp-bar" aria-hidden="true" style={{ background: key.ramp.css }} />
        <span className="category-map-dock-key-ramp-ticks">{key.ramp.ticks.map(tick => <span key={tick.label} style={{ left: `${tick.at}%` }}>{tick.label}</span>)}</span>
      </div>}
      {key.items.length > 0 && <ul>{key.items.map(item => <li key={item.label}><span className={`category-map-dock-key-${item.shape}`} aria-hidden="true"
        data-dashed={item.dashed ? "true" : undefined}
        style={{ "--key": item.color, ...(item.size ? { "--size": `${item.size}px` } : {}), ...(item.stroke ? { "--stroke": item.stroke } : {}) } as CSSProperties} /><span>{item.label}</span></li>)}</ul>}
      <small>{key.note}</small>
    </section>)}
      </div>
);
