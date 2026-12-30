import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 640px)";
const subscribe = (change: () => void) => { const media = window.matchMedia(QUERY); media.addEventListener("change", change); return () => media.removeEventListener("change", change); };
/** A phone gets a drawing with its own shape, so its labels keep their size instead of running into each other. */
export const useNarrow = () => useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
