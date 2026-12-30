'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { isolateModalBackground, modalFocusableElements } from '../../modal-background';
import { STORIES } from './registry.mjs';
import { KANSAS_OUTLINE_CREDIT, downloadCSV, fmt } from './story-kit.mjs';
import { StoryBoundary, useStoryModule } from './story-parts.jsx';
import { useStoryBundle } from './useStoryBundle.js';
import { PUBLIC_LAB_SNAPSHOTS } from '../../labs/public-snapshots.mjs';
import { previewAttachment, snapshotViewAttachment, queueReportAttachment, startResearchReport } from '../../labs/research-reports.mjs';
import { getRecordPreview, ReportFigure } from '../../labs/record-figures.jsx';
import { familyForStory, recordMode, recordRoute, recordLensLabel } from '../../labs/record-catalog.mjs';
import { labsAddress } from '../../science/labs-address.mjs';
import '../../labs/record-research.css';
import { decodeLabView, encodeLabView } from '../../labs/view-state.mjs';
import './record-lab.css';

const SPEEDS = [{ id: .5, label: '½×' }, { id: 1, label: '1×' }, { id: 2, label: '2×' }];

function WaitingPanel({ story, state, retry }) {
  const preview=getRecordPreview(story.id),family=familyForStory(story.id),mode=recordMode(story);
  const [feedback,setFeedback]=useState('');
  const text = state==='loading'?'Checking the released snapshot…':mode!=='snapshot'?'This perspective has a dedicated source study.':'The released snapshot cannot be reached right now.';
  function makeReport(){try{window.location.assign(startResearchReport(previewAttachment(story.id)));}catch(error){setFeedback(error.message);}}
  return <div className="story-waiting story-waiting-real">
    <div className="story-panel"><p className="story-kicker">RETAINED SOURCE FIGURE</p>{preview?<><ReportFigure chart={preview}/><p>{preview.scope}</p><p><a href={preview.sourceUrl} target="_blank" rel="noreferrer">{preview.provider}</a> · {preview.coverage}</p><p>{preview.note}</p></>:<p>No verified figure is available for this perspective. No illustrative data is substituted.</p>}</div>
    <div className="story-panel"><p className="story-kicker">{story.kicker}</p><p role="status"><strong>{text}</strong></p><p>{story.summary}</p><p><strong>In the lab:</strong> {story.try}</p>
      <p>{preview?'The retained figure has its own source, date and scope; it is not an unverified replacement for the current data.':'Try another research lens or check the provider.'}</p>
      {retry&&mode==='snapshot'&&story.status==='ready'&&['offline','waiting','loading'].includes(state)&&<button type="button" className="story-tool" disabled={state==='loading'} onClick={retry}>Retry snapshot</button>}
      {mode!=='snapshot'&&<p><a href={labsAddress(recordRoute(story))}>Open the connected research study ↗</a></p>}
      {preview&&<button type="button" className="story-tool" onClick={makeReport}>Create overview report</button>}{feedback&&<p role="status">{feedback}</p>}
      {family?.members.filter(entry=>entry.id!==story.id).map(entry=><p key={entry.id}><a href={labsAddress(recordRoute(entry))}>{recordLensLabel(entry)} ↗</a></p>)}
      <p><a href="/science?show=charts">All research collections</a></p></div>
  </div>;
}

function downloadJSON(filename, value) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Sources({ story, bundle, controls, time, snapshotSha256 }) {
  const sources = bundle?.sources || story.sources.map(name => ({ name }));
  const observed = bundle?.observed;
  const observedText = value => bundle?.data?.timeUnit === 'Ma' && Number.isFinite(Number(value))
    ? `${Math.abs(Number(value))} Ma` : String(value).replace(/T.*$/, '');
  return <footer className="story-lab-foot" aria-label="Sources and limits">
    <div><h3>Sources</h3><ul>{sources.map(source => <li key={source.name}>{source.url ? <a href={source.url} target="_blank" rel="noopener noreferrer">{source.name}</a> : source.name}{source.license ? <span> · {source.license}</span> : null}</li>)}</ul>
      {observed?.from != null && <p className="story-num">{bundle.data.timeUnit === 'Ma' ? 'Age midpoint coverage' : 'Observed'} {observedText(observed.from)} to {observedText(observed.to)}{bundle.built_at ? ` · built ${bundle.built_at.slice(0, 10)}` : ''}</p>}
      {bundle && <details className="story-provenance"><summary>Snapshot & reproducibility</summary>
        <p>{bundle.data.sourceSnapshot?.retrievedAt ? `Retrieved ${bundle.data.sourceSnapshot.retrievedAt}. ` : ''}This public source snapshot carries its own dates, rights and limits. Download it to retain the exact data used in this view.</p>
        {sources.map(source => <p key={source.name}>{source.citation}</p>)}
        <div className="story-export-actions">
          <button type="button" className="story-tool" onClick={() => downloadJSON(`${story.id}-snapshot.json`, bundle)}>Download source snapshot</button>
          <button type="button" className="story-tool" onClick={() => downloadJSON(`${story.id}-view-receipt.json`, {
            format: 'kfm-local-lab-view-v1', story: story.id, exportedAt: new Date().toISOString(),
            snapshotBuiltAt: bundle.built_at, snapshotSha256, sourceSnapshot: bundle.data.sourceSnapshot || null,
            sourceSnapshots: bundle.data.sourceSnapshots || (bundle.data.sourceSnapshot ? [bundle.data.sourceSnapshot] : []),
            observed: bundle.observed, sources: bundle.sources, controls, time,
            interpretation: 'View settings and source metadata; not a release or admission receipt.',
          })}>Save view receipt</button>
        </div>
      </details>}</div>
    <div><h3>Limits</h3><ul>{(bundle?.data?.limits || [story.limit]).map(limit => <li key={limit}>{limit}</li>)}</ul><p className="story-note">{KANSAS_OUTLINE_CREDIT}</p></div>
  </footer>;
}

function LabContent({ story, paused, reduced }) {
  const { state, bundle, retry } = useStoryBundle(story.status === 'ready' ? story.id : null);
  const storyModule = useStoryModule(story, story.status === 'ready');
  const Visual = state === 'ready' && bundle && storyModule?.default;
  const range = Visual && storyModule.range ? storyModule.range(bundle) : null;
  const canCSV = Boolean(Visual && storyModule.toCSV);
  const [time, setTime] = useState(null), [controls, setControls] = useState({}), [playRequested, setPlaying] = useState(false), [speed, setSpeed] = useState(1);
  const [reportFeedback,setReportFeedback]=useState('');
  const [replayNotice, setReplayNotice] = useState(''), [shareURL, setShareURL] = useState(''), [shareStatus, setShareStatus] = useState('');
  const replayAttempted = useRef(false), shareRequest = useRef(0), shareButton = useRef(null);
  const snapshotSha256 = PUBLIC_LAB_SNAPSHOTS[story.id]?.sha256 || null;
  const motionHeld = Boolean(paused || reduced), playing = playRequested && !motionHeld && Boolean(range);
  const shownTime = time ?? range?.max ?? null;
  const rangeMin = range?.min, rangeMax = range?.max, rangeRate = range?.rate, rangeStep = range?.step || 1;

  useEffect(() => {
    if (!bundle || !snapshotSha256 || !Visual || replayAttempted.current) return;
    const token = new URLSearchParams(window.location.search).get('view');
    if (!token) { replayAttempted.current = true; return; }
    const replay = decodeLabView(token, { story: story.id, snapshotSha256 });
    const climateSettingsValid = replay && (story.id !== 'climate-stripes' ||
      (replay.controls.element === undefined || Object.hasOwn(bundle.data.elements, replay.controls.element)) &&
      (replay.controls.baseline === undefined || bundle.data.baselines.includes(replay.controls.baseline)) &&
      (replay.controls.area === undefined || bundle.data.areas.some(area => area.id === replay.controls.area)));
    const timeValid = replay && (replay.time === null || rangeMin === undefined || replay.time >= rangeMin && replay.time <= rangeMax);
    let live = true;
    // Restoring external URL state is deferred until this source-bound consumer
    // has settled; abandoned or Strict Mode mounts cannot apply a queued replay.
    queueMicrotask(() => {
      if (!live) return;
      replayAttempted.current = true;
      if (!replay || !climateSettingsValid || !timeValid) {
        setReplayNotice('This shared view could not be restored. Its settings are invalid or its source snapshot has changed. The current source opens with its default settings.');
        return;
      }
      setControls(replay.controls); setTime(replay.time); setPlaying(false);
      setReplayNotice('Shared view restored against the exact public source snapshot. Filters, measurements and time follow the saved view.');
    });
    return () => { live = false; };
  }, [bundle, snapshotSha256, Visual, story.id, rangeMin, rangeMax]);
  useEffect(() => () => { shareRequest.current++; }, []);

  const share = async () => {
    const request = ++shareRequest.current;
    try {
      const token = encodeLabView({ story: story.id, controls, time: shownTime, snapshotSha256 });
      const url = new URL(window.location.href);
      url.pathname = '/science'; url.searchParams.set('show', 'charts'); url.searchParams.set('story', story.id); url.searchParams.set('view', token); url.hash = '';
      const href = url.href;
      setShareURL(href); setShareStatus('Preparing a link to this source snapshot and view…');
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(href);
        if (request === shareRequest.current) setShareStatus('Link copied. It reopens this exact source snapshot and view.');
      } catch {
        if (request === shareRequest.current) setShareStatus('Select and copy the link below to share this exact view.');
      }
    } catch {
      if (request === shareRequest.current) { setShareURL(''); setShareStatus('This view could not be encoded. Shorten the search text or reset the view, then try again.'); }
    }
  };

  // Playback advances the shared time only while the tab is visible and motion is allowed.
  const startFrom = useRef(null);
  useEffect(() => { startFrom.current = time; }, [time]);
  useEffect(() => {
    if (!playing) return undefined;
    let frame = 0, last = null, value = startFrom.current === null || startFrom.current >= rangeMax ? rangeMin : startFrom.current;
    const tick = now => {
      frame = 0;
      if (document.hidden) return;
      value += (now - (last ?? now)) / 1000 * (rangeRate || 4) * speed;
      last = now;
      if (value >= rangeMax) { setTime(rangeMax); setPlaying(false); return; }
      setTime(Math.max(rangeMin, Math.min(rangeMax, Math.round(value / rangeStep) * rangeStep)));
      frame = requestAnimationFrame(tick);
    };
    const visibility = () => {
      if (document.hidden) { if (frame) cancelAnimationFrame(frame); frame = 0; }
      else if (!frame) { last = null; frame = requestAnimationFrame(tick); }
    };
    frame = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', visibility);
    return () => { if (frame) cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', visibility); };
  }, [playing, speed, rangeMin, rangeMax, rangeRate, rangeStep]);

  const dismissShare = () => { shareRequest.current++; setShareStatus(''); setShareURL(''); shareButton.current?.focus(); };
  const reset = () => {
    shareRequest.current++; setPlaying(false); setTime(null); setControls({}); setReplayNotice(''); setShareStatus(''); setShareURL('');
    const url = new URL(window.location.href); url.searchParams.delete('view');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  };
  const download = () => { const result = storyModule.toCSV(bundle, { time: shownTime, controls, snapshotSha256 }); if (result) downloadCSV(result.filename, result.rows); };
  const makeReport = (existing=false) => { try { const attachment=snapshotViewAttachment(story.id,bundle,{controls,time:shownTime},snapshotSha256); window.location.assign(existing?queueReportAttachment(attachment):startResearchReport(attachment)); } catch(error) { setReportFeedback(error.message||'Could not create a local report.'); } };
  const scrubberLabel = range ? `${range.label}: ${range.format ? range.format(shownTime) : fmt(shownTime)}` : '';
  return <>
    <div className="story-lab-body" tabIndex={0} role="region" aria-label={`${story.title} content`} onKeyDown={event => {
      // A nested scroller can miss Home or End just after another scroll.
      // The reading region owns these keys when it has focus.
      if (event.target !== event.currentTarget || event.defaultPrevented || (event.key !== 'Home' && event.key !== 'End') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      const region = event.currentTarget;
      region.scrollTop = event.key === 'Home' ? 0 : region.scrollHeight - region.clientHeight;
    }}>
      {replayNotice && <p className="story-replay-notice" role="status">{replayNotice}</p>}
      <StoryBoundary fallback={<WaitingPanel story={story} state="offline"/>}>
        {Visual
          ? <Visual bundle={bundle} mode="lab" paused={paused} reduced={reduced} time={shownTime} onTime={value => { setPlaying(false); setTime(value); }} controls={controls} onControls={setControls} snapshotSha256={snapshotSha256}/>
          : <WaitingPanel story={story} state={story.status === 'planned' ? 'planned' : state} retry={retry}/>}
      </StoryBoundary>
      {Visual && snapshotSha256 && <div className="story-panel"><h3>Create a source-linked research report</h3><p>Capture the view settings and a scoped figure calculated from the verified snapshot. Your report stays local and editable; download the CSV for the exact record export.</p><div className="story-export-actions"><button type="button" className="story-tool" onClick={()=>makeReport()}>Create report</button><button type="button" className="story-tool" onClick={()=>makeReport(true)}>Add to a report</button><Link href="/labs/reports" prefetch={false}>Report Studio</Link></div>{reportFeedback&&<p role="status">{reportFeedback}</p>}</div>}
      {familyForStory(story.id)?.members.length>1&&<div className="story-panel story-related-lenses"><h3>Other perspectives in this collection</h3><div className="story-export-actions">{familyForStory(story.id).members.filter(s=>s.id!==story.id).map(s=><a key={s.id} href={labsAddress(recordRoute(s))}>{recordLensLabel(s)} ↗</a>)}</div></div>}
      {story.relatedLab && <p className="story-lab-related"><Link href={story.relatedLab.href} prefetch={false}>{story.relatedLab.label}</Link></p>}
      <Sources story={story} bundle={state === 'ready' ? bundle : null} controls={controls} time={shownTime} snapshotSha256={snapshotSha256}/>
    </div>
    {Visual && <div className="story-lab-bar" role="group" aria-label="Lab controls">
      {range && <>
        <button type="button" className="story-tool" aria-pressed={playing} disabled={motionHeld} title={motionHeld ? 'Motion is held. Use the timeline.' : undefined} onClick={() => setPlaying(value => !value)}>{playing ? 'Pause' : 'Play'}</button>
        <label className="story-scrubber"><span className="story-num">{scrubberLabel}</span>
          <input type="range" min={range.min} max={range.max} step={range.step || 1} value={shownTime} aria-label={range.label} aria-valuetext={scrubberLabel} onChange={event => { setPlaying(false); setTime(Number(event.target.value)); }}/></label>
        <div className="story-speed" role="group" aria-label="Playback speed">{SPEEDS.map(option => <button type="button" key={option.id} aria-pressed={speed === option.id} aria-label={`Speed ${option.id} times`} disabled={motionHeld} onClick={() => setSpeed(option.id)}>{option.label}</button>)}</div>
      </>}
      <button type="button" className="story-tool" onClick={reset}>Reset</button>
      {snapshotSha256 && <button type="button" className="story-tool" ref={shareButton} onClick={share}>Share this view ↗</button>}
      {canCSV && <button type="button" className="story-tool" onClick={download}><span className="story-tool-long">Download </span>CSV</button>}
      {shareStatus && <div className="story-share-result"><p role="status">{shareStatus}</p><button type="button" className="story-share-dismiss" aria-label="Dismiss sharing feedback" onClick={dismissShare}>×</button>{shareURL && shareStatus.startsWith('Select') && <label>Reproducible view link<input type="text" readOnly value={shareURL} onFocus={event => event.currentTarget.select()} onClick={event => event.currentTarget.select()}/></label>}</div>}
    </div>}
  </>;
}

export function StoryLab({ story, paused, reduced, onMove, onClose }) {
  const dialog = useRef(null), heading = useRef(null);
  const index = STORIES.findIndex(entry => entry.id === story.id);
  const previous = STORIES[(index + STORIES.length - 1) % STORIES.length], next = STORIES[(index + 1) % STORIES.length];
  useLayoutEffect(() => {
    const restore = isolateModalBackground(dialog.current, document.body);
    return restore;
  }, []);
  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, [story.id]);
  useEffect(() => {
    const keyboard = event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); onClose(story.id); return; }
      if (event.key !== 'Tab') return;
      const nodes = dialog.current ? modalFocusableElements(dialog.current).filter(node => node !== heading.current) : [];
      if (!nodes.length) { event.preventDefault(); return; }
      const active = document.activeElement;
      if (event.shiftKey && (active === nodes[0] || active === heading.current)) { event.preventDefault(); nodes.at(-1).focus(); }
      else if (!event.shiftKey && active === nodes.at(-1)) { event.preventDefault(); nodes[0].focus(); }
    };
    document.addEventListener('keydown', keyboard, true);
    return () => document.removeEventListener('keydown', keyboard, true);
  }, [onClose, story.id]);
  return createPortal(<div className="story-lab" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="story-lab-title" data-story={story.id}>
    <header className="story-lab-head">
      <div className="story-lab-title"><span className="story-kicker">{story.kicker}</span><h2 id="story-lab-title" ref={heading} tabIndex={-1}>{story.title}</h2>
        <p className="story-lab-try">{story.try}</p></div>
      <nav className="story-lab-nav" aria-label="Other stories">
        <button type="button" className="story-icon-button" aria-label={`Previous story: ${previous.title}`} onClick={() => onMove(previous.id)}>←</button>
        <span className="story-num" aria-live="polite">{index + 1} / {STORIES.length}</span>
        <button type="button" className="story-icon-button" aria-label={`Next story: ${next.title}`} onClick={() => onMove(next.id)}>→</button>
        <button type="button" className="story-icon-button" aria-label="Close this lab" onClick={() => onClose(story.id)}>×</button>
      </nav>
    </header>
    {story.href ? <div className="story-panel"><p>{story.summary}</p><p>{story.limit}</p><a className="story-tool" href={story.href}>Open {story.title} ↗</a></div>
      : <LabContent key={story.id} story={story} paused={paused} reduced={reduced}/>}
  </div>, document.querySelector('.site-root') || document.body);
}
