// The lab's front screen: two instruments, each already at work, and one plain question on each.
import styles from "./front.module.css";

const INSTRUMENTS = [
  { id: "drill", name: "The Drill", question: "What is under Kansas?", act: "Pick up the drill", alt: "A drill bit under a column of tan clay, brown sand and white gravel.", note: "A real driller's log near Scott City" },
  { id: "rain", name: "The Rain Window", question: "Which rain makes the wheat?", act: "Open the window", alt: "A row of wheat plants, one for each harvest, under streaks of rain.", note: "76 real Kansas harvests" },
] as const;
export type Instrument = typeof INSTRUMENTS[number]["id"];

export function Front({ onTake }: { onTake: (id: Instrument) => void }) {
  return <div className={styles.front}>
    <header><h1>The Field Lab</h1><p>Guess first. Then the real records answer.</p></header>
    <div className={styles.bench}>{INSTRUMENTS.map(({ id, name, question, act, alt, note }) => <a key={id} href={`/field-lab?tool=${id}`} data-tool={id} onClick={event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); onTake(id); }}>
      <picture><img src={`/field-lab/${id}.webp`} srcSet={`/field-lab/${id}-small.webp 640w, /field-lab/${id}.webp 1200w`} sizes="(max-width: 759px) 100vw, 50vw" width={1200} height={1200} alt={alt} fetchPriority="high" /></picture>
      <span className={styles.name}>{name}</span><strong>{question}</strong><b>{act}</b><small>{note}</small>
    </a>)}</div>
  </div>;
}
