'use client';

import { useState } from 'react';
import { HistoricPhotoReportActions } from '../guided-report-actions.jsx';
import { LabChoice, LabControls, LabEnd, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';
import styles from './fort-larned.module.css';

const SIDES = { North: 'north', West: 'west', South: 'south' };

/** The parade ground from above, with the building in the photograph filled in. The words beside the photograph say the same. */
const Plan = ({ here }) => <div className={styles.plan} aria-hidden="true"><b>N</b>{Object.entries(SIDES).map(([side, place]) => <i key={side} data-place={place} data-here={side === here || undefined}/>)}</div>;

export default function FortLarned({ stops, sources, links }) {
  const [at, setAt] = useState(stops[0].id), shown = stops.find(stop => stop.id === at);
  return <>
    <LabOpening beside="photo" question="What was left of Fort Larned in 1965?">
      <LabPicture kansas="dates" note={`${shown.side} side of the parade ground, July 1965.`}>
        <div className={styles.photo}>
          {/* Bundle the exact provider JPEG and keep the archive download alongside it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/labs/fort-larned/${shown.id}.jpg`} alt={shown.alt} width={shown.width} height={shown.height}/>
          <Plan here={shown.side}/>
        </div>
      </LabPicture>
      <LabSay><strong>{shown.title}.</strong> {shown.short}</LabSay>
      <LabControls><LabChoice label="Building" value={at} options={stops.map(stop => [stop.id, stop.mapLabel])} onChange={setAt}/></LabControls>
    </LabOpening>
    {stops.map(stop => <LabPart key={stop.id} title={stop.title} hint={`${stop.side} side`} onToggle={open => open && setAt(stop.id)}><section id={stop.id} className={styles.stop}>
      <p>{stop.story}</p>
      <p className={styles.credit}>Photograph above: {stop.caption} David von Riesen, July 1965, {stop.survey}, Library of Congress.</p>
      <div className={styles.sourceLinks}><a href={stop.photo}>Photo record</a><a href={stop.original}>Original photo</a><a href={stop.interpretation}>Park Service history of this building</a></div>
      <div className={styles.sourceLinks}><HistoricPhotoReportActions small stop={stop}/></div>
    </section></LabPart>)}
    <LabPart title="Sources and method"><section id="fort-sources" className={styles.stop}>{sources}</section></LabPart>
    <LabEnd>{links}</LabEnd>
  </>;
}
