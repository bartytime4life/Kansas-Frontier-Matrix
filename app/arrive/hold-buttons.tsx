"use client";

// Turning the land and coming closer with a press instead of a drag. One button keeps the other five out of the way.
import { useState } from "react";
import type { Step } from "./hold";
import styles from "./model.module.css";

const STEPS: readonly (readonly [step: Step, name: string, icon: string])[] = [
  ["left", "Turn left", "M8 5 4 9l4 4M4 9h9a6 6 0 0 1 0 12h-3"], ["right", "Turn right", "m16 5 4 4-4 4M20 9h-9a6 6 0 0 0 0 12h3"],
  ["closer", "Closer", "M12 5v14M5 12h14"], ["farther", "Farther", "M5 12h14"], ["whole", "Whole state", "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"],
];
export function HoldButtons({ onStep }: { onStep: (step: Step) => void }) {
  const [open, setOpen] = useState(false);
  return <div className={styles.hold} role="group" aria-label="Turn and come closer" data-open={open} data-turn>
    <button type="button" aria-expanded={open} aria-label="Turn and come closer" title="Turn and come closer" onClick={() => setOpen(!open)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3 9.500 5.500M12 3l2.500 2.500M12 21l-2.500-2.500M12 21l2.500-2.500M3 12l2.500-2.500M3 12l2.500 2.500M21 12l-2.500-2.500M21 12l-2.500 2.500" /></svg></button>
    {open && STEPS.map(([step, name, icon]) => <button key={step} type="button" aria-label={name} title={name} onClick={() => onStep(step)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg></button>)}
  </div>;
}
