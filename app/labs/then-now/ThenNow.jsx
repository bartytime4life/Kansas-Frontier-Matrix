'use client';

import GuidedReportActions from '../guided-report-actions.jsx';
import { imageryGuideReport } from '../guided-report-model.mjs';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import styles from './then-now.module.css';
import { LabChoice, LabControls, LabEnd, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';

const viewDescriptions = {
  2021: 'The road and its bridge cross the Arkansas River without a break, just south of the ballfields.',
  2024: 'The road stops where it meets the river. The ballfields are still there, north of the work.',
};

function EditionImage({ edition, footprint, setUnavailable, alt = '' }) {
  const image = useRef(null);
  useEffect(() => {
    // A request can fail before the page hydrates and attaches its error handler.
    if (image.current?.complete && !image.current.naturalWidth) setUnavailable(true);
  }, [edition.preview, setUnavailable]);
  // These fixed-size, already encoded local assets need no runtime image service.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={image} src={edition.preview} width={footprint.width} height={footprint.height} alt={alt} draggable={false} onError={() => setUnavailable(true)}/>;
}

export default function ThenNow({ pair, crossing, marker, inventoryHref }) {
  const [older, newer] = pair.editions;
  const [mode, setMode] = useState('swipe');
  const [split, setSplit] = useState(50);
  const [unavailable, setUnavailable] = useState(false);
  const [showMarker, setShowMarker] = useState(true);
  const bridgeMarker = showMarker && <span className={styles.marker} style={marker} aria-hidden="true"/>;

  return <main className={styles.page}>
    <LabOpening beside="square" question="Where did the bridge go?">
      <LabPicture note="Arkansas River at Garden City, from the air. The ring marks the bridge.">
        {unavailable ? <p className={styles.unavailable} role="status">A picture did not load. The words and the source links below still work.</p>
          : mode === 'swipe' ? <div className={styles.stage} style={{ '--split': `${split}%` }}>
            <div className={styles.newer} aria-hidden="true"><EditionImage edition={newer} footprint={pair.footprint} setUnavailable={setUnavailable}/></div>
            <div className={styles.older} aria-hidden="true"><EditionImage edition={older} footprint={pair.footprint} setUnavailable={setUnavailable}/></div>
            <b className={styles.left} aria-hidden="true">{older.year}</b><b className={styles.right} aria-hidden="true">{newer.year}</b>
            <div className={styles.divider} aria-hidden="true"><span>‹ ›</span></div>
            <div className={styles.ground}>{bridgeMarker}</div>
            <input className={styles.range} type="range" min="0" max="100" step="1" value={split} aria-label={`Slide between ${older.year} and ${newer.year}`} aria-valuetext={`${split} percent shows ${older.year}, ${100 - split} percent shows ${newer.year}`} onChange={event => setSplit(Number(event.target.value))}/>
          </div> : <div className={styles.duo}>{pair.editions.map(edition => <figure key={edition.year}>
            <EditionImage edition={edition} footprint={pair.footprint} setUnavailable={setUnavailable} alt={viewDescriptions[edition.year]}/>{bridgeMarker}<figcaption>{edition.year}</figcaption>
          </figure>)}</div>}
      </LabPicture>
      <LabSay>In <strong>{older.year}</strong> the road crosses the river. In <strong>{newer.year}</strong> it stops at the bank, while a new bridge is built.</LabSay>
      <LabControls>
        <LabChoice label="How to compare" value={mode} options={[['swipe', 'Slide'], ['side-by-side', 'Side by side']]} onChange={setMode}/>
        <label className={styles.markBridge}><input type="checkbox" checked={showMarker} disabled={unavailable} onChange={event => setShowMarker(event.target.checked)}/> Mark the bridge</label>
      </LabControls>
    </LabOpening>

    <LabPart title="What to look for" hint="In each picture"><section id="crossing-title" className={styles.words}>
      <dl>{pair.editions.map(edition => <div key={edition.year}><dt>{edition.year}</dt><dd>{viewDescriptions[edition.year]}</dd></div>)}</dl>
      <p>Drag the line across the picture, or use the arrow keys. Home shows {newer.year} and End shows {older.year}.</p>
    </section></LabPart>
    <LabPart title="The bridge’s own record" hint="Finished in late 2024"><section id="crossing-bridge" className={styles.words}>
      <p>In 2023 the state asked for bids to replace the U.S. 83 Business bridge, number 004, as project {crossing.project}. The Kansas Department of Transportation’s yearly report says the work was finished in late 2024. Its bridge list has the new one as {crossing.structure}.</p>
      <ul>
        {inventoryHref && <li><Link href={inventoryHref} prefetch={false}>See {crossing.structure} among Kansas bridges</Link></li>}
        <li><a href={crossing.notice}>The 2023 call for bids</a></li>
        <li><a href={pair.project}>The state’s report that it was finished</a></li>
        <li><a href={crossing.inventoryQuery}>The state’s bridge list</a></li>
      </ul>
    </section></LabPart>
    <LabPart title="Sources and method"><section id="source-title" className={styles.words}>
      <p>Each year names a statewide set of pictures. The exact day each was taken here is not recorded. Colors and shadows differ from set to set, so only the shapes should be compared.</p>
      {pair.editions.map(edition => <div key={edition.year}><h3>{edition.year}</h3><p>{edition.window}</p><p><a href={edition.catalog}>Catalog and terms of use</a> · <a href={edition.export}>Open the original picture</a></p></div>)}
      <p>{pair.source}, {pair.license}. Both pictures cover the same ground, {pair.footprint.width} by {pair.footprint.height} dots, and are smaller copies of the originals. The ring is the point the state’s bridge list gives.</p>
    </section></LabPart>
    <LabEnd><GuidedReportActions small ready={!unavailable} capture={() => imageryGuideReport(pair, mode, split, showMarker)}/></LabEnd>
  </main>;
}
