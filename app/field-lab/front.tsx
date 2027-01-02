// The lab's front screen: six instruments, each already at work, one plain question on each, a bench for the
// visitor's own question, and two experiments to do outdoors.
import styles from "./front.module.css";

const INSTRUMENTS = [
  { id: "drill", name: "The Drill", question: "What is under Kansas?", act: "Pick up the drill", alt: "A drill bit under a column of tan clay, brown sand and white gravel.", note: "A real driller's log near Scott City" },
  { id: "rain", name: "The Rain Window", question: "Which rain makes the wheat?", act: "Open the window", alt: "A row of wheat plants, one for each harvest, under streaks of rain.", note: "76 real Kansas harvests" },
  { id: "microscope", name: "The Microscope", question: "How many must you count?", act: "Look closer", alt: "Drawings of pollen grains in a bright round field, crossing a hairline.", note: "Pollen from old mud at Cheyenne Bottoms" },
  { id: "seismograph", name: "The Seismograph", question: "How fast do big quakes run out?", act: "Shake the sieve", alt: "A brass sieve holding a pile of stones, one for each earthquake.", note: "983 recorded Kansas earthquakes" },
  { id: "river", name: "The River Gauge", question: "What happened to this river?", act: "Draw your line", alt: "Blue water rising and falling through the years against a painted board, then nearly gone.", note: "The Arkansas River at Garden City" },
  { id: "storms", name: "The Storm Counter", question: "More tornadoes than before?", act: "Count them", alt: "Small funnels hanging from a storm cloud, one for each tornado, in a column for each decade.", note: "4,582 recorded Kansas tornadoes" },
  { id: "loom", name: "The Loom", question: "Test your own question", act: "Choose two things", alt: "Dyed threads crossing between two wooden beams, one for each year.", note: "27 kinds of record, across Kansas" },
] as const;
/** The Field Kit: experiments done outdoors, with things people already own. */
const KIT = [
  { id: "shadow", name: "The Shadow Stick", question: "Where on Earth are you?", note: "A stick, the sun and a ruler", alt: "A striped stick on the prairie with a long shadow." },
  { id: "stars", name: "The Star Count", question: "How dark is your sky?", note: "A clear night and your own eyes", alt: "The stars of Orion over a dark prairie." },
] as const;
export type Instrument = typeof INSTRUMENTS[number]["id"] | typeof KIT[number]["id"];

export function Front({ onTake }: { onTake: (id: Instrument) => void }) {
  const open = (id: Instrument) => (event: React.MouseEvent) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); onTake(id); };
  return <div className={styles.front}>
    <header><h1>The Field Lab</h1><p>Guess first. Then the real records answer.</p></header>
    <div className={styles.bench}>{INSTRUMENTS.map(({ id, name, question, act, alt, note }) => <a key={id} href={`/field-lab?tool=${id}`} data-tool={id} onClick={open(id)}>
      <picture><img src={`/field-lab/${id}.webp`} srcSet={`/field-lab/${id}-small.webp 640w, /field-lab/${id}.webp 1000w`} sizes={id === "loom" ? "(max-width: 759px) 100vw, 50vw" : "(max-width: 759px) 50vw, 25vw"} width={1000} height={id === "loom" ? 500 : 1000} alt={alt} /></picture>
      <span className={styles.name}>{name}</span><strong>{question}</strong><b>{act}</b><small>{note}</small>
    </a>)}</div>
    <section className={styles.kit} aria-labelledby="kit-title"><div><h2 id="kit-title">Now go outside</h2><p>Measure Kansas yourself.</p></div>{KIT.map(({ id, name, question, note, alt }) => <a key={id} href={`/field-lab?tool=${id}`} data-tool={id} onClick={open(id)}>
      <picture><img src={`/field-lab/${id}-small.webp`} width={640} height={640} alt={alt} loading="lazy" /></picture><span><b>{name}</b><strong>{question}</strong><small>{note}</small></span>
    </a>)}</section>
  </div>;
}
