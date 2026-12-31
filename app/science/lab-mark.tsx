import { THING } from "../chart-colors.mjs";
import marks from "./lab-marks.json";

type Mark = { kind: string; values: (number | null)[]; second?: (number | null)[]; first: string; last: string };
export type MarkId = keyof typeof marks;
const W = 320, H = 88, round = (value: number) => Number(value.toFixed(1));
const known = (values: (number | null)[]) => values.filter((value): value is number => value !== null);

/** Cold blue through pale to warm red, as on the weather twin's own page. */
function warmth(share: number) {
  const [from, to] = share < .5 ? [[44, 96, 150], [224, 232, 227]] : [[224, 232, 227], [196, 84, 58]], step = share < .5 ? share * 2 : share * 2 - 1;
  return `rgb(${from.map((value, at) => Math.round(value + (to[at] - value) * step)).join(",")})`;
}
/** One line per unbroken run, so a missing year stays a gap. */
function line(values: (number | null)[], most: number) {
  let path = "", drawing = false;
  values.forEach((value, at) => {
    if (value === null) { drawing = false; return; }
    path += `${drawing ? "L" : "M"}${round(at * W / (values.length - 1))} ${round(H - value / most * (H - 6))}`; drawing = true;
  });
  return path;
}

/** A record of a thing that has its own color is drawn in it. The rest are gold. */
const OWN: Partial<Record<MarkId, string>> = { "river-flow": THING.water, "black-gold": THING.oil, "harvest-since-1866": THING.wheat };

/** A small picture of a lab's own records. The words beside it say what it shows, so it is hidden from screen readers. */
export function LabMark({ id, look }: { id: MarkId; look: Record<string, string> }) {
  const { kind, values, second, first, last } = marks[id] as Mark, all = known([...values, ...second ?? []]), most = Math.max(...all), least = Math.min(...all), wide = W / values.length, own = OWN[id];
  return <span className={look.mark} aria-hidden="true">
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" focusable="false">
      {kind === "stripes" && values.map((value, at) => value !== null && <path key={at} d={`M${round(at * wide)} 0h${round(wide + .3)}v${H}h-${round(wide + .3)}z`} fill={warmth((value - least) / (most - least))} />)}
      {kind === "bars" && <path className={look.fill} d={values.map((value, at) => value ? `M${round(at * wide + wide * .12)} ${H}v${round(-Math.max(1, value / most * (H - 6)))}h${round(wide * .76)}V${H}z` : "").join("")} />}
      {kind === "area" && <><path className={look.wash} style={{ fill: own }} d={`${line(values, most)}L${W} ${H}L0 ${H}z`} /><path className={look.line} style={{ stroke: own }} d={line(values, most)} /></>}
      {kind === "lines" && <><path className={look.line} style={{ stroke: own }} d={line(values, most)} /><path className={look.other} style={{ stroke: THING.corn }} strokeDasharray="7 4" d={line(second ?? [], most)} /></>}
    </svg>
    <span><i>{first}</i><i>{last}</i></span>
  </span>;
}
