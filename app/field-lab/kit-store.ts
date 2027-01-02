"use client";

// What a visitor measured, kept on their own device so it is still there when they come back in from outside. Nothing
// here is ever sent to the site.
import kit from "./kit.generated.json";
import { isTry, type Try } from "./shadow-model";
import { isCount, PATTERNS, type Count, type PatternId } from "./stars-model";

export type KitTown = Readonly<{ id: string; name: string; county: string; lon: number; lat: number; people: number }>;
export const TOWNS: readonly KitTown[] = (kit.towns as [string, string, string, number, number, number][]).map(([id, name, county, lon, lat, people]) => ({ id, name, county, lon, lat, people }));
const byId = new Map(TOWNS.map(town => [town.id, town]));
export const townOf = (id: string | null | undefined) => byId.get(id ?? "") ?? null;
export const townsIn = (county: string) => TOWNS.filter(town => town.county === county).sort((a, b) => b.people - a.people);

export type Kit = Readonly<{ v: 1; town: string | null; unit: "in" | "cm"; stick: number; shadow: Readonly<{ guess: number | null; out: boolean; tries: readonly Try[]; other: Try | null }>; stars: Readonly<{ guess: number | null; out: boolean; /** Which stars they went out to count, kept because the season may turn before they come back. */ pattern: PatternId | null; counts: readonly Count[] }> }>;
export const EMPTY: Kit = { v: 1, town: null, unit: "in", stick: 39.37, shadow: { guess: null, out: false, tries: [], other: null }, stars: { guess: null, out: false, pattern: null, counts: [] } };
const KEY = "kfm-field-kit-v1";
/** The most tries kept for one experiment. */
export const MOST = 12;
const size = (value: unknown, least: number, most: number) => typeof value === "number" && value >= least && value <= most ? value : null;

/** Reads what was saved, dropping anything that isn't a whole measurement. */
export function parseKit(text: string | null): Kit {
  let raw: Partial<Kit> | null = null; try { raw = JSON.parse(text ?? "null") as Partial<Kit> | null; } catch { /* Unreadable is the same as nothing saved. */ } if (!raw || raw.v !== 1) return EMPTY;
  const known = (item: Try) => byId.has(item.town), list = (value: unknown): unknown[] => Array.isArray(value) ? value.slice(-MOST) : [];
  return { v: 1, town: townOf(raw.town)?.id ?? null, unit: raw.unit === "cm" ? "cm" : "in", stick: size(raw.stick, 6, 240) ?? EMPTY.stick,
    shadow: { guess: size(raw.shadow?.guess, 0.5, 2000), out: raw.shadow?.out === true, tries: list(raw.shadow?.tries).filter(isTry).filter(known), other: isTry(raw.shadow?.other) && known(raw.shadow.other) ? raw.shadow.other : null },
    stars: { guess: size(raw.stars?.guess, 0, 99), out: raw.stars?.out === true, pattern: Object.keys(PATTERNS).includes(raw.stars?.pattern ?? "") ? raw.stars!.pattern : null, counts: list(raw.stars?.counts).filter(isCount) } };
}
export const loadKit = () => { try { return parseKit(localStorage.getItem(KEY)); } catch { return EMPTY; } };
/** False when this browser would not keep it. */
export const saveKit = (next: Kit) => { try { localStorage.setItem(KEY, JSON.stringify(next)); return true; } catch { return false; } };
/** Today where the visitor is, as 2027-01-02. */
export const today = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
export const dayAfter = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const dayWords = (date: string, long = false) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: long ? "long" : undefined, month: long ? "long" : "short", day: "numeric" }).format(Date.parse(`${date}T00:00:00Z`));
