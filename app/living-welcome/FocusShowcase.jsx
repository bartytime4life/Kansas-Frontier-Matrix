import { useLayoutEffect, useRef, useState } from 'react';
import { CapabilityPreview } from './CapabilityPreview.jsx';
import { tourPicture } from './card-stills.mjs';

const dropPicture = event => { event.currentTarget.hidden = true; };

/**
 * The chosen map's picture frame. It opens on that card's saved map frame, a
 * dated sample that starts no request beyond its own image. The recorded tours
 * for the topic sit under it as tiles; a tour's video is requested only when its
 * tile is pressed, and then plays in this same frame with its source clock and
 * limitation. The panel's heading arrives as children so it can sit on the picture.
 */
export function FocusShowcase({ title, still = null, tours = [], paused = false, onPreview, children }) {
 const frame = useRef(null);
 const [playing, setPlaying] = useState(null);
 const tour = tours.find(item => item.id === playing) ?? null;
 // A tour is taller than the picture it replaces; keep its frame at the top of the panel.
 useLayoutEffect(() => { if (playing) { const panel = frame.current?.closest?.('.welcome-focus'); if (panel) panel.scrollTop = 0; } }, [playing]);
 return <div className="focus-showcase" data-playing={Boolean(tour)}>
  <div className="focus-hero" ref={frame}>
   {tour ? <>
    <CapabilityPreview key={tour.id} demo={tour} paused={paused} autoPlay className="focus-tour"/>
    <button type="button" className="focus-hero-close" aria-label="Close the tour and show the map picture" onClick={() => setPlaying(null)}><span aria-hidden="true">×</span></button>
   </> : <>
    <button type="button" className="focus-hero-open" aria-label={`Open the full-screen live preview of ${title}`} title={still ? `Sample view saved ${still.capturedOn} at ${still.capturedTime}: ${[still.map, still.key, still.layers].filter(Boolean).join(' · ')}` : undefined} onClick={onPreview}>
     {/* eslint-disable-next-line @next/next/no-img-element -- Exact saved frame of this card's map; a dated sample, not a live layer. */}
     {still && <img src={still.src} srcSet={still.srcSet} sizes="340px" width={still.width} height={still.height} alt="" decoding="async" draggable={false} onError={dropPicture}/>}
    </button>
    <span className="focus-hero-cue" aria-hidden="true">Preview ⤢</span>
    {still && <span className="focus-hero-date" data-partial={still.partial || undefined}>Sample · {still.capturedOn} · {still.partial ? 'source missing' : still.capturedTime}</span>}
    <div className="focus-head">{children}</div>
   </>}
  </div>
  {tour && <div className="focus-head">{children}</div>}
  {tours.length > 0 && <div className="focus-tours" role="group" aria-label={`Recorded tours for ${title}`}>
   {tours.map(item => {
    const picture = tourPicture(item.id), on = playing === item.id;
    return <button type="button" key={item.id} className="focus-tour-tile" data-tour={item.id} aria-pressed={on} onClick={() => setPlaying(on ? null : item.id)}>
     {/* eslint-disable-next-line @next/next/no-img-element -- Small crop of the tour's own captured poster. */}
     {picture && <img src={picture.src} width={picture.width} height={picture.height} alt="" loading="lazy" decoding="async" draggable={false} onError={dropPicture}/>}
     <span className="focus-tour-copy"><small><span aria-hidden="true">{on ? '■' : '▶'} </span>{item.context ? 'Related tour' : 'Recorded tour'} · {item.durationSeconds} s</small><strong>{item.title}</strong></span>
    </button>;
   })}
  </div>}
 </div>;
}

const CLOCK = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
// How each preview-layer state reads: showing, still loading, nothing to draw, or failed.
const LAYER_TONE = { 'dated-frame': 'on', records: 'on', 'map-layer': 'on', calculated: 'on', loading: 'wait', empty: 'none', 'zoom-in': 'none', unavailable: 'off' };
const FRAME_WORD = { calculated: 'calculated for', visible: 'visible-band', geocolor: 'GeoColor', infrared: 'Infrared', 'water-vapor': 'Water vapor' };

/**
 * What one preview layer is showing right now, in the stage caption's own words:
 * its source clock when it has one, the number of records its provider returned,
 * or the plain reason nothing is drawn. Nothing here is estimated.
 */
export function layerReading(layer) {
 const tone = LAYER_TONE[layer.state] ?? 'none', at = Date.parse(layer.observedAt ?? '');
 const value = layer.state === 'unavailable' ? 'unavailable' : layer.state === 'loading' ? 'loading…' : layer.state === 'empty' ? 'no records returned' : layer.state === 'zoom-in' ? 'closer zoom needed'
  : layer.product === 'true-color' ? 'image date unavailable'
  : Number.isFinite(at) ? `${FRAME_WORD[layer.product] ?? 'scan'} ${CLOCK.format(at)}`
  : layer.state === 'records' && Number.isInteger(layer.count) ? `${layer.count.toLocaleString('en-US')} ${layer.count === 1 ? 'record' : 'records'} returned`
  : layer.state === 'calculated' ? 'calculated' : tone === 'on' ? 'on the map' : String(layer.state ?? 'not reported');
 return { tone, value };
}

// The airspace preview reports an edition, not a layer state. An edition that is not current is
// still drawn, so it counts as showing, but it is marked as aged rather than passed off as current.
function aviationReading(aviation) {
 if (!aviation || aviation.state === 'hidden') return null;
 const label = 'FAA airspace';
 if (aviation.state === 'unavailable') return { id: 'aviation', label, tone: 'off', value: 'unavailable' };
 if (aviation.state !== 'ready' || !aviation.edition) return { id: 'aviation', label, tone: 'wait', value: 'loading…' };
 return { id: 'aviation', label, tone: aviation.edition.state === 'CURRENT' ? 'on' : 'aged', value: `${String(aviation.edition.state).toLowerCase()} edition · NASR ${aviation.cycle}` };
}

/**
 * The chosen map at a glance, from what is actually there.
 * The catalogue: one mark for every collection the data library files under the
 * topic, lit where the collection has map geometry, on a scale set by the fullest topic.
 * The map: each layer the preview map is showing now, with its own source clock or the
 * count its provider returned. Counts are links' counts, not data admitted by the welcome.
 * `expect` is how many layers the topic's preview declares: their room is held from the
 * start, so the panel does not move when the readings arrive.
 */
export function FocusFacts({ record = null, most = 0, layers = null, aviation = null, state = 'loading', expect = 0, scene = '' }) {
 const ready = state === 'ready' && Boolean(layers), plane = ready ? aviationReading(aviation) : null;
 const rows = ready ? [...layers.filter(layer => layer.state !== 'hidden').map(layer => ({ id: layer.id, label: layer.label, ...layerReading(layer) })), ...(plane ? [plane] : [])] : [];
 const showing = rows.filter(row => row.tone === 'on' || row.tone === 'aged').length;
 const share = (part, whole) => whole > 0 ? Math.max(0, Math.min(1, part / whole)) : 0;
 const slots = Math.max(most, record?.total ?? 0), mapped = Math.min(record?.mapped ?? 0, record?.total ?? 0);
 return <div className="focus-glance">
  {record?.total > 0 && <div className="focus-record" title={`${record.total} of the data library's catalogued collections are filed under this topic; ${mapped} of them ${mapped === 1 ? 'has' : 'have'} map geometry. One mark for each collection, on a scale of ${slots}, the fullest topic.`}>
   <p><span>In the catalogue</span><em><strong>{record.total}</strong> {record.total === 1 ? 'collection' : 'collections'}</em>{mapped > 0 && <em data-lit=""><strong>{mapped}</strong> with geometry</em>}</p>
   <i className="focus-ticks" aria-hidden="true" style={{ '--slots': slots, '--total': share(record.total, slots), '--mapped': share(mapped, slots) }}/>
  </div>}
  <div className="focus-now" data-state={state === 'unavailable' ? 'unavailable' : !ready ? 'waiting' : rows.length ? 'layers' : 'view'} style={{ '--rows': Math.max(expect, rows.length) }}>
   {rows.length > 0
    ? <><p><span>On the map now</span><em><strong>{showing}</strong> of {rows.length} showing</em></p>
     <ul aria-label="Layers on the preview map now">{rows.map((row, index) => <li key={row.id ?? index} data-tone={row.tone} title={`${row.label}: ${row.value}`}><i aria-hidden="true"/><span>{row.label}</span><b>{row.value}</b></li>)}</ul></>
    : <><p><span>{ready ? 'View' : 'On the map now'}</span><em><strong className="focus-fact-word">{state === 'unavailable' ? 'map preview unavailable' : ready ? scene : 'reading the map…'}</strong></em></p>
     {/* Until the map answers, each declared layer holds its row; nothing is reported for it yet. */}
     {state !== 'unavailable' && !ready && expect > 0 && <ul aria-hidden="true">{Array.from({ length: expect }, (_, index) => <li key={index} data-tone="wait" data-pending=""><i/><span/><b>loading…</b></li>)}</ul>}</>}
  </div>
 </div>;
}
