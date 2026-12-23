"use client";

import { useMemo, useSyncExternalStore } from "react";
import { MAP_VIEWS_KEY, parsePlaces, STORAGE_KEY, type MyPlaces } from "../my-places";

// The list lives in localStorage. Where the browser blocks storage or it is full, it lasts until the page is closed or reloaded.
let held: string | null = null;
const listeners = new Set<() => void>();
const stored = (key: string) => { try { return window.localStorage.getItem(key); } catch { return null; } };
const readRaw = () => held ?? stored(STORAGE_KEY);
const readMapViews = () => stored(MAP_VIEWS_KEY);
const readHeld = () => held !== null;
const onServer = () => undefined;
const notHeld = () => false;
function subscribe(listener: () => void) {
  listeners.add(listener); window.addEventListener("storage", listener);
  return () => { listeners.delete(listener); window.removeEventListener("storage", listener); };
}

/** Applies a change to the list as stored now, so two open tabs do not undo each other. False when the change does not fit. */
export function changePlaces(change: (places: MyPlaces) => MyPlaces | null): boolean {
  const next = change(parsePlaces(readRaw()));
  if (!next) return false;
  const raw = JSON.stringify(next);
  try { window.localStorage.setItem(STORAGE_KEY, raw); held = null; } catch { held = raw; }
  for (const listener of listeners) listener();
  return true;
}

/** The visitor's places. Undefined on the server and while the page starts, when they are not known yet. */
export function usePlaces(): MyPlaces | undefined {
  const raw = useSyncExternalStore<string | null | undefined>(subscribe, readRaw, onServer);
  return useMemo(() => raw === undefined ? undefined : parsePlaces(raw), [raw]);
}
/** True when the browser would not save the list. */
export const usePlacesUnsaved = () => useSyncExternalStore(subscribe, readHeld, notHeld);
export const useSavedMapViews = () => useSyncExternalStore<string | null | undefined>(subscribe, readMapViews, onServer);
