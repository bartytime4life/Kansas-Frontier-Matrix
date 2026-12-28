// The visitor's guess, always in chalk, so it can never be mistaken for a record. The patterns are the ones geologists
// use on paper: bricks for limestone, dashes for shale, dots for sand.
import type { Guess } from "./drill-model";

const PATTERNS: Record<Guess, string> = {
  soil: "M6 8l3 5M17 5l-2 5M27 10l3 4M36 6l-3 5M10 20l-3 4M22 18l3 5M33 21l-2 4M5 31l3 4M17 30l-2 5M29 32l3 4M38 29l-2 5",
  clay: "M2 8q5-4 10 0t10 0t10 0t8 0M2 20q5-4 10 0t10 0t10 0t8 0M2 32q5-4 10 0t10 0t10 0t8 0",
  sand: "M5 6h.1M15 11h.1M26 5h.1M36 10h.1M9 18h.1M20 21h.1M31 17h.1M4 28h.1M14 33h.1M25 29h.1M36 34h.1M37 24h.1",
  shale: "M2 6h12M19 6h14M36 6h4M8 14h15M28 14h10M2 22h9M16 22h14M35 22h5M7 30h14M26 30h12M2 37h12M19 37h14",
  limestone: "M0 12h40M0 25h40M0 38h40M12 0v12M32 0v12M22 12v13M12 25v13M32 25v13",
};
export function ChalkDefs() {
  return <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}><defs>
    <filter id="chalk" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4" result="grain" /><feDisplacementMap in="SourceGraphic" in2="grain" scale="2.6" result="rough" /><feColorMatrix in="grain" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -3.4 2.75" result="holes" /><feComposite in="rough" in2="holes" operator="in" /></filter>
    {(Object.keys(PATTERNS) as Guess[]).map(id => <pattern key={id} id={`chalk-${id}`} width="40" height="38" patternUnits="userSpaceOnUse"><path d={PATTERNS[id]} fill="none" stroke="#f4eee0" strokeOpacity=".74" strokeWidth={id === "sand" ? 3 : 1.7} strokeLinecap="round" /></pattern>)}
  </defs></svg>;
}
/** One chalk block. It fills whatever box it is given. */
export function ChalkBlock({ kind, first = true, last = true }: { kind: Guess; first?: boolean; last?: boolean }) {
  return <svg width="100%" height="100%" aria-hidden="true" style={{ display: "block", overflow: "visible" }} filter="url(#chalk)">
    <rect x="1.5" y={first ? 1.5 : 0} width="calc(100% - 3px)" height={first || last ? "calc(100% - 2px)" : "100%"} fill={`url(#chalk-${kind})`} stroke="#f4eee0" strokeWidth="2.4" />
  </svg>;
}
