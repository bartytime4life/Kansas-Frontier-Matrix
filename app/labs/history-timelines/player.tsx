"use client";
import { useEffect, useState } from "react";
import styles from "./timelines.module.css";

/** Play button, large readout and slider over `count` steps, shared by the treaty, oil and gas, and Congress pages. */
export function StepPlayer({ step, count, label, valueText, playLabel, interval, onStep }: {
  step: number; count: number; label: string; valueText: string; playLabel: string; interval: number; onStep: (step: number) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const running = playing && step < count - 1;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => onStep(step + 1), interval);
    return () => clearTimeout(timer);
  }, [running, step, interval, onStep]);
  return <div className={styles.controls}>
    <button type="button" className={styles.play} aria-label={running ? "Pause" : playLabel} onClick={() => {
      if (!running && step >= count - 1) onStep(0);
      setPlaying(!running);
    }}>{running ? "❚❚" : "▶"}</button>
    <span className={styles.readout}>{valueText}</span>
    <input className={styles.slider} type="range" min={0} max={count - 1} value={step} aria-label={label} aria-valuetext={valueText}
      onChange={event => { setPlaying(false); onStep(Number(event.target.value)); }} />
  </div>;
}
