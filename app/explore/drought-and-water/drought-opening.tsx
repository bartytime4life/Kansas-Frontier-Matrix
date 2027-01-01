"use client";
// This week's drought map over the counties. A saved week stands in, with its own date, until the newest one arrives.
import { useEffect, useEffectEvent, useState } from "react";
import { droughtSentence, share } from "../../county-today";
import { USDM_CATEGORIES, usdmDateLabel, validDroughtMap } from "../../drought-monitor";
import { LabPart } from "../../labs/lab-frame.jsx";
import { CountyGuide, Marks, type GuideFrame } from "../county-guide";
import styles from "../county-guide.module.css";
import { driestFirst, dryness, levelName, type Anchor, type Week } from "./dryness";

export function DroughtOpening({ frame, at, saved }: { frame: GuideFrame; at: Anchor; saved: Week }) {
  const { shapes } = frame, make = (week: Week) => { const made = dryness(week, shapes, at); return { ...made, order: driestFirst(made.counties) }; };
  const [shown, setShown] = useState(() => make(saved)), [state, setState] = useState<"asking" | "ready" | "failed">("asking"), [turn, setTurn] = useState(0);
  const arrived = useEffectEvent((week: Week) => setShown(make(week)));
  useEffect(() => {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 45000); let gone = false;
    fetch("/api/drought-monitor", { signal: stop.signal }).then(async reply => { const next: unknown = reply.ok ? await reply.json() : null; if (!validDroughtMap(next)) throw new Error(); if (!gone) { if (next.date >= saved.date) arrived(next); setState("ready"); } })
      .catch(() => { if (!gone) setState("failed"); }).finally(() => clearTimeout(timer));
    return () => { gone = true; clearTimeout(timer); stop.abort(); };
  }, [turn, saved]);
  const { date, kansas, levels, counties, order } = shown, day = usdmDateLabel(date), here = levels.filter(({ dm }) => kansas[dm] > 0);
  const worst = kansas.findLastIndex(value => value > 0);
  return <CountyGuide frame={frame} question="How dry is Kansas now?" label="Kansas counties, from the driest to the least dry" order={order} tell={fips => `${counties[fips].name}: ${counties[fips].worst < 0 ? "not dry" : `${levelName(counties[fips].worst)} on ${share(counties[fips].shares[counties[fips].worst])}`}`}
    note={<Marks items={[...here.map(({ dm }) => [USDM_CATEGORIES[dm].color, USDM_CATEGORIES[dm].name, "patch"] as const), ["#1c2733", "Not dry", "patch"]]} />}
    art={<><clipPath id="dry-state">{shapes.map(shape => <path key={shape.fips} d={shape.path} />)}</clipPath><g clipPath="url(#dry-state)">{levels.map(({ dm, path }) => <path key={dm} d={path} fill={USDM_CATEGORIES[dm].color} fillRule="evenodd" stroke="#101923" strokeWidth="1" />)}</g>{shapes.map(shape => <path key={shape.fips} d={shape.path} fill="none" stroke="#101923" strokeOpacity=".55" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}</>}
    say={county => <><strong>{day}.</strong> {county ? <>{county.name}: {droughtSentence(counties[county.fips])}</> : worst < 0 ? "No part of Kansas is abnormally dry or in drought." : worst === 0 ? <>None of Kansas is in drought. About {share(kansas[0])} is abnormally dry.</> : <>Drought covers about <strong>{share(kansas[1])} of Kansas</strong>. The worst is {levelName(worst)}, on {share(kansas[worst])}.</>}
      {state === "failed" && <> The newest map did not load. <button type="button" className={styles.again} onClick={() => { setState("asking"); setTurn(count => count + 1); }}>Try again</button></>}</>}>
    {county => <LabPart title={county ? `${county.name} by level` : "Kansas by level"} hint={`Week of ${day}`}><div id="dry-levels">
      <dl className={styles.figures}>{USDM_CATEGORIES.map((level, dm) => { const value = (county ? counties[county.fips].shares : kansas)[dm]; return <div key={level.id}><dt>{level.name}{dm < 4 && " or worse"}</dt><dd>{value > 0 ? share(value) : "none"}</dd></div>; })}</dl>
      <div className={styles.words}><p>&ldquo;Abnormally dry&rdquo; is a warning level, not drought. The experts who draw the map weigh rain, soil, streams and reports from the ground. It shows broad areas, so it can&rsquo;t say how dry one field or one well is.</p></div>
    </div></LabPart>}
  </CountyGuide>;
}
