'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FeatureCollection } from 'geojson';
import { loadMapLibre, type Map as MapLibreMap } from '../maplibre-seam';
import { ORIENTATION_SOURCE_ID, orientationSource, orientationLayers } from '../kansas-orientation';
import { readBoundedJson } from '../bounded-json';
import './workspace.css';

type Product = { state: string; reason?: string; releaseId?: string; sourceId?: string; retrievedAt?: string; freshness?: string; measurementFreshness?: string; limitation?: string; sourceUrl?: string; rightsUrl?: string; evidenceRole?: string; approvalExpiresAt?: string; payloadSha256?: string; data?: FeatureCollection };
const reasons: Record<string, string> = { PIPELINE_NOT_CONFIGURED: 'Nothing has been prepared yet.', NO_APPROVED_RELEASE: 'Nothing has been prepared yet.', RELEASE_STORE_UNAVAILABLE: 'Published data is temporarily unavailable.', APPROVAL_INVALID: 'This copy is still being checked.', APPROVAL_REVOKED: 'This copy was checked and taken down.' };
const RECORD_PAGE_SIZE = 25;
const searchText = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ').trim();
export default function CuratedWorkspace() {
  const [source, setSource] = useState('usgs-streamflow');
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [release, setRelease] = useState('');
  const [history, setHistory] = useState<{ releaseId: string; publishedAt: string }[]>([]);
  const [recordQuery, setRecordQuery] = useState(''), [recordPage, setRecordPage] = useState(0);
  const recordSearch = useRef<HTMLInputElement>(null), recordsHeading = useRef<HTMLHeadingElement>(null);
  const [choosing, setChoosing] = useState(false);
  const [mapState, setMapState] = useState('Map not started');
  const container = useRef<HTMLDivElement>(null), map = useRef<MapLibreMap | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const abort = new AbortController(); const timer = setTimeout(() => abort.abort(), 15000);
    let current = true;
    queueMicrotask(() => { if (current) { setLoading(true); setProduct(null); setSelected(null); } });
    void fetch('/api/curated/' + source + (release ? '?release=' + encodeURIComponent(release) : ''), { cache: 'no-store', signal: abort.signal })
      .then(async response => { const data = await readBoundedJson(response, 8 * 1024 * 1024 + 65536, abort.signal) as Product;
        if (!data || typeof data.state !== 'string' || (data.data && (data.data.type !== 'FeatureCollection' || !Array.isArray(data.data.features) || data.evidenceRole !== 'EXTERNAL_CONTEXT_ONLY' || data.sourceId !== source))) throw new Error();
        if (current) setProduct(data); })
      .catch(() => { if (current) setProduct({ state: 'unavailable', reason: 'Request failed. Retry to check the published release.' }); })
      .finally(() => { clearTimeout(timer); if (current) setLoading(false); });
    return () => { current = false; clearTimeout(timer); abort.abort(); };
  }, [source, release, attempt]);
  useEffect(() => {
    const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 15000);
    void fetch('/api/curated/' + source + '/history', { cache: 'no-store', signal: controller.signal })
      .then(r => readBoundedJson(r, 65536, controller.signal)).then(value => {
        const items = (value as { items?: unknown }).items;
        if (!controller.signal.aborted && Array.isArray(items)) setHistory(items.filter((v): v is { releaseId: string; publishedAt: string } => typeof v?.releaseId === 'string' && /^[a-f0-9]{64}$/.test(v.releaseId) && typeof v.publishedAt === 'string').slice(0, 20));
      }).catch(() => {}).finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [source, attempt]);
  useEffect(() => {
    const interval = setInterval(() => { if (document.visibilityState === 'visible') setAttempt(v => v + 1); }, 60000);
    return () => clearInterval(interval);
  }, []);
  useEffect(() => {
    if (!product?.data) return;
    const expires = Date.parse(product.approvalExpiresAt ?? '');
    const timer = setTimeout(() => setProduct({ state: 'withheld', reason: 'Release approval expired. Refresh to check for an approved update.' }), Number.isFinite(expires) ? Math.max(0, Math.min(expires - Date.now(), 2147483647)) : 0);
    return () => clearTimeout(timer);
  }, [product]);
  useEffect(() => {
    let disposed = false; let instance: MapLibreMap | null = null;
    void loadMapLibre().then(runtime => {
      if (disposed || !container.current) return;
      runtime.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs'); runtime.setWorkerCount(1);
      instance = new runtime.Map({ container: container.current, center: [-98.4, 38.6], zoom: 5.5,
        style: { version: 8, sources: { [ORIENTATION_SOURCE_ID]: orientationSource() }, layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#101e2b' } },
          ...orientationLayers({ land: '#1b3540', outline: '#83a5aa', muted: '#456c7e', graticule: '#294350' })] } });
      map.current = instance;
      instance.on('load', () => { if (!disposed) { setReady(true); setMapState('Map ready'); } });
      instance.addControl(new runtime.NavigationControl());
      instance.on('error', () => { if (!disposed) setMapState('Some map content could not be drawn. Records remain available below.'); });
    }).catch(() => { if (!disposed) setMapState('Map unavailable. Records remain available below.'); });
    return () => { disposed = true; map.current = null; instance?.remove(); };
  }, []);
  useEffect(() => {
    const instance = map.current; if (!instance || !ready) return;
    for (const id of ['curated-points','curated-outline','curated-areas']) if (instance.getLayer(id)) instance.removeLayer(id);
    if (instance.getSource('curated')) instance.removeSource('curated');
    if (!product?.data || product.sourceId !== source) return;
    // Expired alert geometry is removed from the active display; historical records stay labeled.
    const data: FeatureCollection = { ...product.data, features: product.data.features.filter(f => f.properties?.expired !== true) };
    instance.addSource('curated', { type: 'geojson', data });
    instance.addLayer({ id: 'curated-areas', type: 'fill', source: 'curated', filter: ['==','$type','Polygon'], paint: { 'fill-color': '#e3b26e', 'fill-opacity': 0.25 } });
    instance.addLayer({ id: 'curated-outline', type: 'line', source: 'curated', filter: ['==','$type','Polygon'], paint: { 'line-color': '#e3b26e', 'line-width': 2 } });
    instance.addLayer({ id: 'curated-points', type: 'circle', source: 'curated', filter: ['==','$type','Point'], paint: { 'circle-color': '#7bdcc8', 'circle-radius': 6, 'circle-stroke-color': '#102830', 'circle-stroke-width': 1 } });
    const clicked = (event: { features?: { id?: string | number }[] }) => { const id = event.features?.[0]?.id; if (id !== undefined) setSelected(String(id)); };
    instance.on('click', 'curated-points', clicked); instance.on('click', 'curated-areas', clicked);
    return () => { instance.off('click', 'curated-points', clicked); instance.off('click', 'curated-areas', clicked); };
  }, [product, source, ready]);
  const features = useMemo(() => product?.sourceId === source ? product.data?.features ?? [] : [], [product, source]);
  const feature = features.find(f => String(f.id) === selected);
  const recordIndex = useMemo(() => features.map(feature => ({ feature, text: searchText([
    feature.id, feature.properties?.headline, feature.properties?.stationId, feature.properties?.stationName,
  ].filter(value => typeof value === 'string' || typeof value === 'number').join(' ')) })), [features]);
  const matchingRecords = useMemo(() => {
    const words = searchText(recordQuery).split(' ').filter(Boolean);
    return recordIndex.filter(row => words.every(word => row.text.includes(word))).map(row => row.feature);
  }, [recordIndex, recordQuery]);
  const recordPages = Math.max(1, Math.ceil(matchingRecords.length / RECORD_PAGE_SIZE));
  const page = Math.min(recordPage, recordPages - 1), firstRecord = page * RECORD_PAGE_SIZE;
  const pageRecords = matchingRecords.slice(firstRecord, firstRecord + RECORD_PAGE_SIZE);
  const clearRecordSearch = () => { setRecordQuery(''); setRecordPage(0); recordSearch.current?.focus(); };
  const changeRecordPage = (next: number) => {
    setRecordPage(next);
    recordsHeading.current?.focus({ preventScroll: true });
    recordsHeading.current?.scrollIntoView({ block: 'start' });
  };
  const publishedCollection = product?.sourceId === source && product.evidenceRole === 'EXTERNAL_CONTEXT_ONLY'
    && product.data?.type === 'FeatureCollection' && Array.isArray(product.data.features)
    && ['available', 'empty', 'partial'].includes(product.state);
  const emptyRecords = loading || !product ? 'Checking for source records…'
    : product.reason === 'NO_APPROVED_RELEASE' ? 'No saved copy is ready to show.'
    : product.state === 'withheld' ? 'There are no records to show yet. The reason is above.'
    : !publishedCollection ? 'Source records are unavailable. Refresh to check again.'
    : product.state === 'partial' ? 'This copy is incomplete and has no records to show.'
    : 'No records in this set.';
  // Only an empty shelf reads as "nothing yet". A source that is down, or a copy taken down, keeps its own reason in view.
  const nothingYet = !loading && (product?.reason === 'PIPELINE_NOT_CONFIGURED' || product?.reason === 'NO_APPROVED_RELEASE');
  const notes = <>
    <p role="status">{loading ? 'Loading…' : product?.data ? `${product.state}${product.freshness ? ' · saved: ' + product.freshness : ''}` : product ? 'Nothing to show yet.' : 'Not checked'}</p>
    {product?.reason && <p>{reasons[product.reason] ?? (product.reason.includes(' ') ? product.reason : 'Published data is unavailable. Refresh to check again.')}</p>}
  </>;
  return <main className="kfm-look curated-workspace">
    <h1>Prepared records</h1>
    <p>{nothingYet ? 'This page is for river readings and weather alerts saved at one moment, and nothing is here yet.' : 'River readings and weather alerts saved at one moment.'} For live warnings, go to weather.gov.</p>
    {!nothingYet && notes}
    {!loading && !product?.data && <p className="curated-nexts"><a className="curated-next" href="/datasets">See the data tables →</a><a className="curated-next" href={source === 'nws-alerts' ? '/?topic=weather' : '/?topic=water'}>{source === 'nws-alerts' ? 'See current weather alerts on the map →' : 'See current river gauges on the map →'}</a></p>}
    <details className="curated-fold" open={product?.data || choosing ? true : undefined} onToggle={event => setChoosing(event.currentTarget.open)}><summary>Choose a source or an earlier copy</summary>
    <div className="curated-toolbar"><label>Source <select value={source} onChange={e => { setSource(e.target.value); setRelease(''); setHistory([]); setRecordQuery(''); setRecordPage(0); }}><option value="usgs-streamflow">USGS streamflow</option><option value="nws-alerts">NWS Kansas alerts</option></select></label>
      <label>Saved <select value={release} onChange={e => { setRelease(e.target.value); setRecordPage(0); }}><option value="">Latest</option>{history.map(h => <option key={h.releaseId} value={h.releaseId}>{h.publishedAt}</option>)}</select></label>
      <button type="button" disabled={loading} onClick={() => setAttempt(v => v + 1)}>{loading ? 'Checking…' : 'Refresh'}</button></div>
    {nothingYet && notes}
    {product?.data && source === 'usgs-streamflow' && <p>Measurement freshness: {product.measurementFreshness ?? 'unknown'}. Retrieval time does not change observation dates.</p>}
    {product?.retrievedAt && <p>Retrieved <time dateTime={product.retrievedAt}>{product.retrievedAt}</time> · {features.length} records</p>}
    <div ref={container} className="curated-map" hidden={!product?.data} role="region" aria-label="Map of the saved Kansas records" />
    {product?.data && <p>{mapState} · Records without a location are only in the list below.</p>}
    {product?.releaseId && <p><a href={'/api/curated/' + source + '?release=' + product.releaseId + '&download=1'} download={source + '-' + product.releaseId + '.json'}>Download these records</a><br /><small>File check: {product.payloadSha256}</small></p>}
    {product?.sourceUrl && <p><a href={product.sourceUrl}>Provider query</a>{' · '}<a href={product.rightsUrl}>Provider terms</a></p>}
    {product?.limitation && <p>{product.limitation}</p>}
    {feature && <section aria-label="Selected source record"><h2>Selected record</h2><dl>{Object.entries(feature.properties ?? {}).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value === null ? 'Missing' : typeof value === 'object' ? JSON.stringify(value) : String(value)}</dd></div>)}</dl></section>}
    <section className="curated-record-browser" aria-labelledby="curated-records-heading">
      <h2 id="curated-records-heading" ref={recordsHeading} tabIndex={-1}>Source records</h2>
      <div className="curated-record-search"><label>Search source records<input ref={recordSearch} type="search" value={recordQuery} placeholder="Station, alert or record ID" onChange={event => { setRecordQuery(event.target.value); setRecordPage(0); }} /></label>{recordQuery && <button type="button" onClick={clearRecordSearch}>Clear search</button>}</div>
      <p className="curated-record-help">Find a river gauge or an alert by name.</p>
      {features.length > 0 && <p role="status" aria-live="polite" aria-atomic="true">{matchingRecords.length ? `Showing ${firstRecord + 1}–${firstRecord + pageRecords.length} of ${matchingRecords.length} ${recordQuery.trim() ? 'matching ' : ''}records${recordQuery.trim() ? ` · ${features.length} in this set` : ''}.` : `No records match “${recordQuery}” in this set.`}</p>}
      {features.length ? <ul className="curated-records">{pageRecords.map(f => <li key={String(f.id)}><button type="button" aria-pressed={selected === String(f.id)} onClick={() => setSelected(String(f.id))}>{String(f.properties?.headline ?? f.properties?.stationId ?? f.id)}{f.properties?.expired ? ' · expired' : ''}</button><small>{String(f.properties?.observedAt ?? '')}{' '}{f.properties?.value === null ? 'Missing value' : f.properties?.value !== undefined ? String(f.properties.value) + ' ' + String(f.properties.unit ?? 'unit unavailable') : ''}</small></li>)}</ul> : <p role="status">{emptyRecords}</p>}
      {recordPages > 1 && <nav className="curated-record-pagination" aria-label="Source record pages"><button type="button" disabled={page === 0} onClick={() => changeRecordPage(page - 1)}>Previous records</button><span>Page {page + 1} of {recordPages}</span><button type="button" disabled={page === recordPages - 1} onClick={() => changeRecordPage(page + 1)}>Next records</button></nav>}
    </section>
    </details>
  </main>;
}
