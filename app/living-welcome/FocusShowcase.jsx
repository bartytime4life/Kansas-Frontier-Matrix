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
    <button type="button" className="focus-hero-open" aria-label={`Open the full-screen live preview of ${title}`} title={still ? `Sample view saved ${still.capturedOn}: ${[still.map, still.layers].filter(Boolean).join(' · ')}` : undefined} onClick={onPreview}>
     {/* eslint-disable-next-line @next/next/no-img-element -- Exact saved frame of this card's map; a dated sample, not a live layer. */}
     {still && <img src={still.src} srcSet={still.srcSet} sizes="340px" width={still.width} height={still.height} alt="" decoding="async" draggable={false} onError={dropPicture}/>}
    </button>
    <span className="focus-hero-cue" aria-hidden="true">Live preview ⤢</span>
    {still && <span className="focus-hero-date">Sample view · {still.capturedOn}</span>}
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

// How each preview-layer state reads as a dot: drawn, still loading, nothing to draw, or failed.
const LAYER_TONE = { 'dated-frame': 'on', records: 'on', 'map-layer': 'on', loading: 'wait', empty: 'none', 'zoom-in': 'none', unavailable: 'off' };
const LAYER_WORD = { on: 'drawn', wait: 'loading', none: 'nothing to draw at this view', off: 'unavailable' };

/**
 * The chosen map at a glance: how much of the public record sits under the
 * topic, how much of that has map geometry, and whether the preview's starter
 * layers have drawn. Counts are links' counts, not data admitted by the welcome.
 */
export function FocusFacts({ record = null, most = 0, layers = null, scene = '' }) {
 const shown = layers ? layers.filter(layer => layer.state !== 'hidden') : null;
 const tones = shown?.map(layer => LAYER_TONE[layer.state] ?? 'none') ?? [];
 const drawn = tones.filter(tone => tone === 'on').length;
 const share = (part, whole) => whole > 0 ? Math.max(0, Math.min(1, part / whole)) : 0;
 return <dl className="focus-facts">
  {record && <div title={`${record.total} of the public data library's collections are filed under this topic.`}>
   <dt>Collections</dt>
   <dd><strong>{record.total}</strong><i className="focus-meter" aria-hidden="true" style={{ '--fill': share(record.total, most) }}/></dd>
  </div>}
  {record && <div title={`${record.mapped} of those ${record.total} have map geometry.`}>
   <dt>On the map</dt>
   <dd><strong>{record.mapped}</strong><i className="focus-meter" aria-hidden="true" style={{ '--fill': share(record.mapped, record.total) }}/></dd>
  </div>}
  <div className="focus-fact-layers" title={shown?.length ? shown.map((layer, index) => `${layer.label}: ${LAYER_WORD[tones[index]]}`).join(' · ') : undefined}>
   <dt>{shown?.length ? 'Preview layers' : 'View'}</dt>
   {shown?.length
    ? <dd><strong>{drawn}<span> / {shown.length}</span></strong><span className="focus-dots" aria-hidden="true">{tones.map((tone, index) => <i key={shown[index].id ?? index} data-tone={tone}/>)}</span></dd>
    : <dd><strong className="focus-fact-word">{layers ? scene : '…'}</strong></dd>}
  </div>
 </dl>;
}
