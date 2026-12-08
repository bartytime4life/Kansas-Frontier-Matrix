"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { loadMapLibre, type Map as MapLibreMap, type MapSourceDataEvent } from "../maplibre-seam";
import { ORIENTATION_SOURCE_ID, orientationSource } from "../kansas-orientation";
import { readBoundedJson } from "../bounded-json";
import {
  SATELLITE_LIBRARY_LAYERS, SATELLITE_DISCOVERY_SOURCES,
  isSatelliteAvailability, satelliteAvailabilityPath,
  satelliteLibraryLayer, satelliteTilePath, satelliteTimeLabel,
  type SatelliteAvailability,
} from "../satellite-library";
import styles from "./satellite-library.module.css";
import { satelliteImageStateAfterData, type SatelliteImageState } from "./satellite-image-state";
import { selectSatellitePeriod, type SatelliteTimeRequest } from "./satellite-selection";

const INITIAL_LAYER = "VIIRS_NOAA20_CorrectedReflectance_TrueColor";
const BOUNDARY_LAYER = "satellite-library-kansas";
const MAP_START_TIMEOUT_MS = 20000;
const RASTER_TIMEOUT_MS = 30000;
const KANSAS_BOUNDS: [[number, number], [number, number]] = [[-102.1, 36.9], [-94.5, 40.1]];
const GROUPS = [...new Set(SATELLITE_LIBRARY_LAYERS.map(layer => layer.group))];
type RasterOwner = { map: MapLibreMap; sourceId: string; layerId: string; dispose: () => void };

function replaceSelectionUrl(layer: string, time?: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("layer", layer);
  if (time) url.searchParams.set("time", time); else url.searchParams.delete("time");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

export default function SatelliteLibrary() {
  const [layerId, setLayerId] = useState(INITIAL_LAYER);
  const [time, setTime] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [availability, setAvailability] = useState<SatelliteAvailability | null>(null);
  const [loading, setLoading] = useState(true);
  const [availabilityError, setAvailabilityError] = useState("");
  const [dateNote, setDateNote] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [opacity, setOpacity] = useState(90);
  const [mapAttempt, setMapAttempt] = useState(0);
  const [rasterAttempt, setRasterAttempt] = useState(0);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState("");
  const [basemapError, setBasemapError] = useState(false);
  const [imageState, setImageState] = useState<SatelliteImageState>("idle");
  const [legendError, setLegendError] = useState(false);
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const rasterRef = useRef<RasterOwner | null>(null);
  const requestedTime = useRef<SatelliteTimeRequest | null>(null);
  const manualRefresh = useRef(false);
  const availabilityGeneration = useRef(0);
  const mapGeneration = useRef(0);
  const rasterGeneration = useRef(0);
  const opacityRef = useRef(90);
  const layer = satelliteLibraryLayer(layerId)!;
  const validAvailability = availability?.layerId === layerId ? availability : null;
  const selectedTime = validAvailability?.times.includes(time) ? time : "";
  const timeIndex = validAvailability?.times.indexOf(selectedTime) ?? -1;
  const worldviewUrl = `https://worldview.earthdata.nasa.gov/?l=${encodeURIComponent(layerId)}${selectedTime ? `&t=${encodeURIComponent(selectedTime)}` : ""}&v=-104,35,-92,42`;

  useEffect(() => {
    const restore = () => {
      const query = new URLSearchParams(window.location.search);
      const restored = satelliteLibraryLayer(query.get("layer"));
      availabilityGeneration.current += 1;
      rasterGeneration.current += 1;
      rasterRef.current?.dispose();
      // A time from an unknown layer cannot authorize a default product's date.
      requestedTime.current = restored && query.get("time") ? { time: query.get("time")!, origin: "shared" } : null;
      manualRefresh.current = false;
      setAvailability(null); setTime(""); setImageState("idle"); setLoading(true);
      setAvailabilityError(""); setDateNote(""); setLegendError(false);
      setLayerId(restored?.id ?? INITIAL_LAYER);
      setAttempt(value => value + 1); setHydrated(true);
    };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const controller = new AbortController();
    const generation = ++availabilityGeneration.current;
    const request = requestedTime.current;
    const refresh = manualRefresh.current;
    let active = true;
    const isCurrent = () => active && availabilityGeneration.current === generation;
    const timeout = window.setTimeout(() => {
      if (!isCurrent()) return;
      active = false; controller.abort();
      setAvailability(null); setAvailabilityError("The provider date check timed out. Try again shortly."); setLoading(false);
    }, 20000);
    rasterGeneration.current += 1; rasterRef.current?.dispose();
    void fetch(satelliteAvailabilityPath(layerId, refresh), { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const value = await readBoundedJson(response, 128 * 1024, controller.signal);
        if (!response.ok) {
          const message = value && typeof value === "object" && "message" in value && typeof value.message === "string" ? value.message : "Provider dates are unavailable. Try again shortly.";
          throw new Error(message);
        }
        if (!isSatelliteAvailability(value, layerId)) throw new Error("The provider date list could not be verified. Try again shortly.");
        if (!isCurrent()) return;
        const selected = selectSatellitePeriod(layer, value.times, request);
        requestedTime.current = null; manualRefresh.current = false;
        setAvailability(value); setTime(selected.time ?? ""); setDateNote(selected.note);
        if (selected.time) replaceSelectionUrl(layerId, selected.time);
      })
      .catch((error: unknown) => {
        if (!isCurrent()) return;
        setAvailability(null);
        setAvailabilityError(error instanceof Error ? error.message : "Provider dates are unavailable. Try again shortly.");
      })
      .finally(() => { window.clearTimeout(timeout); if (isCurrent()) setLoading(false); });
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, [hydrated, layerId, attempt, layer]);

  useEffect(() => {
    const generation = ++mapGeneration.current;
    let active = true;
    let instance: MapLibreMap | null = null;
    let resize: ResizeObserver | null = null;
    const isCurrent = () => active && mapGeneration.current === generation;
    const stop = () => {
      if (!active) return;
      active = false; window.clearTimeout(timeout); resize?.disconnect();
      if (instance) {
        if (rasterRef.current?.map === instance) { rasterGeneration.current += 1; rasterRef.current.dispose(); }
        instance.off("load", onLoad); instance.off("error", onError); instance.off("webglcontextlost", onContextLost);
        if (mapRef.current === instance) mapRef.current = null;
        instance.remove();
      }
    };
    const fail = (message: string) => {
      if (!isCurrent()) return;
      stop(); setMapReady(false); setMapError(message);
    };
    const onLoad = () => { if (isCurrent()) { window.clearTimeout(timeout); setMapReady(true); } };
    const onError = (event: { error: { message: string }; sourceId?: string }) => { if (isCurrent() && event.sourceId === "streets") setBasemapError(true); };
    const onContextLost = () => fail("The map lost its graphics connection. Restart the map or open this layer in NASA Worldview.");
    const timeout = window.setTimeout(() => fail("The map took too long to start. Restart the map or open this layer in NASA Worldview."), MAP_START_TIMEOUT_MS);
    void loadMapLibre().then(runtime => {
      if (!isCurrent() || !mapContainer.current) return;
      runtime.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs"); runtime.setWorkerCount(1);
      instance = new runtime.Map({
        container: mapContainer.current,
        center: [-98.3, 38.5], zoom: 5.6, minZoom: 2, maxZoom: 17,
        bounds: KANSAS_BOUNDS, fitBoundsOptions: { padding: 35 },
        attributionControl: { compact: true },
        style: { version: 8, sources: {
          streets: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>' },
          [ORIENTATION_SOURCE_ID]: orientationSource(),
        }, layers: [
          { id: "background", type: "background", paint: { "background-color": "#0c242b" } },
          { id: "streets", type: "raster", source: "streets", paint: { "raster-opacity": 0.48, "raster-saturation": -0.7 } },
          { id: BOUNDARY_LAYER, type: "line", source: ORIENTATION_SOURCE_ID, filter: ["==", ["get", "role"], "outline"], paint: { "line-color": "#f0cf80", "line-width": 1.5, "line-opacity": 0.9 } },
        ] },
      });
      mapRef.current = instance;
      instance.addControl(new runtime.NavigationControl({ showCompass: false }), "top-right");
      instance.addControl(new runtime.ScaleControl({ unit: "metric" }), "bottom-left");
      instance.on("load", onLoad); instance.on("error", onError); instance.on("webglcontextlost", onContextLost);
      resize = new ResizeObserver(() => { if (isCurrent()) instance?.resize(); });
      resize.observe(mapContainer.current);
    }).catch(() => fail("This browser could not start the satellite map. Restart it or continue with the provider links below."));
    return stop;
  }, [mapAttempt]);

  useEffect(() => {
    const instance = mapRef.current;
    if (!instance || !mapReady || !selectedTime || loading || availabilityError) return;
    rasterRef.current?.dispose();
    const generation = ++rasterGeneration.current;
    const sourceId = `satellite-library-image-${generation}`;
    const rasterId = `${sourceId}-raster`;
    let active = true;
    let failed = false;
    const sameSelection = () => mapRef.current === instance && rasterGeneration.current === generation;
    const isCurrent = () => active && sameSelection() && rasterRef.current?.sourceId === sourceId;
    const dispose = () => {
      if (!active) return;
      active = false; window.clearTimeout(timeout);
      if (mapRef.current === instance) {
        instance.off("sourcedata", onData); instance.off("error", onError);
        if (instance.getLayer(rasterId)) instance.removeLayer(rasterId);
        if (instance.getSource(sourceId)) instance.removeSource(sourceId);
      }
      if (rasterRef.current?.sourceId === sourceId) rasterRef.current = null;
    };
    const onData = (event: MapSourceDataEvent) => {
      if (!isCurrent() || failed || event.sourceId !== sourceId) return;
      const next = satelliteImageStateAfterData("loading", sourceId, event);
      if (next === "loaded") {
        window.clearTimeout(timeout);
        setImageState(previous => isCurrent() && !failed ? satelliteImageStateAfterData(previous, sourceId, event) : previous);
      }
    };
    const onError = (event: { error: { message: string }; sourceId?: string }) => {
      if (!isCurrent() || event.sourceId !== sourceId) return;
      failed = true; window.clearTimeout(timeout); setImageState("partial");
    };
    rasterRef.current = { map: instance, sourceId, layerId: rasterId, dispose };
    queueMicrotask(() => { if (isCurrent() && !failed) setImageState(previous => previous === "idle" ? "loading" : previous); });
    instance.on("sourcedata", onData); instance.on("error", onError);
    const timeout = window.setTimeout(() => {
      if (!isCurrent()) return;
      failed = true; setImageState("partial"); dispose();
    }, RASTER_TIMEOUT_MS);
    try {
      instance.addSource(sourceId, { type: "raster", tiles: [satelliteTilePath(layer.id, selectedTime)], tileSize: 256, maxzoom: layer.maxZoom, attribution: layer.attribution });
      instance.addLayer({ id: rasterId, type: "raster", source: sourceId, paint: { "raster-opacity": opacityRef.current / 100, "raster-fade-duration": 0 } }, BOUNDARY_LAYER);
    } catch {
      failed = true; dispose();
      queueMicrotask(() => { if (sameSelection()) setImageState("partial"); });
    }
    return dispose;
  }, [mapReady, mapAttempt, rasterAttempt, layer, selectedTime, loading, availabilityError]);

  useEffect(() => {
    const owner = rasterRef.current;
    if (mapReady && owner && mapRef.current === owner.map && owner.map.getLayer(owner.layerId)) owner.map.setPaintProperty(owner.layerId, "raster-opacity", opacity / 100);
  }, [opacity, mapReady]);

  const chooseLayer = (id: string) => {
    if (!satelliteLibraryLayer(id) || id === layerId) return;
    availabilityGeneration.current += 1; rasterGeneration.current += 1; rasterRef.current?.dispose();
    requestedTime.current = selectedTime ? { time: selectedTime, origin: "layer", previousPeriod: layer.period } : null;
    manualRefresh.current = false;
    setAvailability(null); setTime(""); setLoading(true); setAvailabilityError(""); setImageState("idle"); setDateNote(""); setLegendError(false);
    setLayerId(id); replaceSelectionUrl(id);
  };
  const chooseTime = (next: string) => {
    if (loading || !validAvailability?.times.includes(next) || next === time) return;
    rasterGeneration.current += 1; rasterRef.current?.dispose(); setImageState("loading"); setTime(next); setDateNote(""); replaceSelectionUrl(layerId, next);
  };
  const checkDates = (refresh: boolean) => {
    if (loading) return;
    availabilityGeneration.current += 1; rasterGeneration.current += 1; rasterRef.current?.dispose();
    requestedTime.current = selectedTime ? { time: selectedTime, origin: "refresh" } : requestedTime.current;
    manualRefresh.current = refresh;
    setLoading(true); setAvailabilityError(""); setDateNote(""); setImageState("idle"); setLegendError(false); setAttempt(value => value + 1);
  };
  const retryImage = () => { rasterGeneration.current += 1; rasterRef.current?.dispose(); setImageState("idle"); setRasterAttempt(value => value + 1); };
  const restartMap = () => {
    rasterGeneration.current += 1; rasterRef.current?.dispose(); setMapReady(false); setMapError(""); setBasemapError(false); setImageState("idle"); setMapAttempt(value => value + 1);
  };
  const imageStatus = loading ? "Checking provider dates…" : availabilityError ? "Satellite imagery unavailable" : mapError ? "Map unavailable in this browser" : !mapReady ? "Preparing the map…" : imageState === "partial" ? "Coverage incomplete or unavailable" : imageState === "loaded" ? "Source image loaded · coverage may contain gaps" : selectedTime ? "Loading the selected period…" : "Choose an available period";

  return <main className={styles.library}>
    <header className={styles.header}>
      <div className={styles.brand}><Link href="/">← Explorer</Link><span>KANSAS FRONTIER MATRIX <span aria-hidden="true">/</span> EARTH OBSERVATION</span></div>
      <div className={styles.heading}><div><p className={styles.eyebrow}>A different view of the same place</p><h1>Satellite library</h1></div><p>Read Kansas through clouds, land, water and light.<br /><span>{SATELLITE_LIBRARY_LAYERS.length} dated layers · NASA GIBS and mission partners</span></p></div>
    </header>

    <section className={styles.workspace} aria-label="Satellite layer viewer">
      <div className={styles.mapColumn}>
        <div className={styles.mapHeading}><span>{layer.group}</span><h2>{layer.title}</h2>{layer.archive && <span className={styles.archive}>Historical archive</span>}</div>
        <div className={styles.mapFrame}>
          <div className={styles.map} ref={mapContainer} role="region" aria-label={`${layer.title} satellite map over Kansas`} />
          <div className={styles.mapDate}><span>SELECTED SOURCE PERIOD</span><strong>{selectedTime ? satelliteTimeLabel(layer, selectedTime) : loading ? "Checking available dates…" : "Date unavailable"}</strong></div>
          <button type="button" className={styles.fit} disabled={!mapReady} onClick={() => mapRef.current?.fitBounds(KANSAS_BOUNDS, { padding: 35, duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 450 })}>Fit Kansas</button>
          {mapError && <div className={styles.mapFallback}><strong>Continue with the source</strong><p>{mapError}</p><button type="button" onClick={restartMap}>Restart map</button><a href={worldviewUrl} target="_blank" rel="noreferrer">View in NASA Worldview ↗</a></div>}
        </div>
        <div className={styles.mapStatus} role="status" aria-live="polite" aria-atomic="true" data-state={availabilityError || mapError || imageState === "partial" ? "warning" : "default"}><i aria-hidden="true" /><span>{imageStatus}</span>{imageState === "partial" && <button type="button" onClick={retryImage}>Retry imagery</button>}</div>
        <p className={styles.coverageNote}>Blank areas can reflect clouds, swath gaps, missing coverage or quality screening. They do not establish the absence of a phenomenon.{basemapError && " Some street-map tiles are unavailable; the Kansas outline remains visible."}</p>
        <div className={styles.timeline}>
          <label className={styles.field} htmlFor="satellite-date"><span>Source date / period</span><select id="satellite-date" value={selectedTime} disabled={!validAvailability || loading} onChange={event => chooseTime(event.target.value)}>{!selectedTime && <option value="">{loading ? "Checking dates…" : "No verified date"}</option>}{validAvailability && [...validAvailability.times].reverse().map(date => <option key={date} value={date}>{satelliteTimeLabel(layer, date)}</option>)}</select></label>
          <div className={styles.dateButtons}><button type="button" disabled={!validAvailability || timeIndex <= 0 || loading} onClick={() => validAvailability && chooseTime(validAvailability.times[timeIndex - 1])} aria-label="Previous available satellite period">← Previous</button><button type="button" disabled={!validAvailability || timeIndex < 0 || timeIndex >= validAvailability.times.length - 1 || loading} onClick={() => validAvailability && chooseTime(validAvailability.times[timeIndex + 1])} aria-label="Next available satellite period">Next →</button></div>
        </div>
        <div className={styles.catalogCheck}><button type="button" onClick={() => checkDates(true)} disabled={loading} aria-busy={loading}>{loading ? "Checking dates…" : "Refresh dates"}</button><p>{validAvailability ? <>Provider catalog checked <time dateTime={validAvailability.checkedAt}>{validAvailability.checkedAt.slice(0, 19).replace("T", " ")} UTC</time></> : "Provider catalog has not been verified."}<span>This checks available dates, not image acquisition time.</span></p></div>
        {dateNote && <p className={styles.inlineNote} role="status">{dateNote}</p>}
        {availabilityError && <div className={styles.availabilityError} role="alert"><p>{availabilityError}</p><button type="button" onClick={() => checkDates(true)}>Check dates again</button><a href={worldviewUrl} target="_blank" rel="noreferrer">Open provider viewer ↗</a></div>}
        {validAvailability && <p className={styles.dateNote}>{validAvailability.note} {validAvailability.times.length} recent advertised {validAvailability.times.length === 1 ? "period" : "periods"} available.</p>}
      </div>

      <aside className={styles.controls} aria-label="Layer choices and source information">
        <label className={styles.field} htmlFor="satellite-layer"><span>01 / Choose a satellite layer</span><select id="satellite-layer" value={layerId} onChange={event => chooseLayer(event.target.value)}>{GROUPS.map(group => <optgroup key={group} label={group}>{SATELLITE_LIBRARY_LAYERS.filter(item => item.group === group).map(item => <option key={item.id} value={item.id}>{item.title}{item.archive ? " · archive" : ""}</option>)}</optgroup>)}</select></label>
        <p className={styles.description}>{layer.description}</p>
        <label className={styles.opacity} htmlFor="satellite-opacity"><span>Satellite opacity <output htmlFor="satellite-opacity">{opacity}%</output></span><input id="satellite-opacity" type="range" min="0" max="100" step="5" value={opacity} onChange={event => { opacityRef.current = Number(event.target.value); setOpacity(opacityRef.current); }} /></label>
        <dl className={styles.facts}><div><dt>Detail / sampling</dt><dd>{layer.sampling}</dd></div><div><dt>Observation rhythm</dt><dd>{layer.cadence}</dd></div><div><dt>Provider</dt><dd>{layer.attribution}</dd></div></dl>
        {/* Native provider color scales retain their original pixels and do not need an image optimization service. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {layer.legendUrl && <figure className={styles.legend}><figcaption>Provider legend</figcaption>{legendError ? <p>The legend image is unavailable. <a href={layer.colorMapUrl ?? layer.metadataUrl} target="_blank" rel="noreferrer">Open provider color scale ↗</a></p> : <a href={layer.legendUrl} target="_blank" rel="noreferrer" title="Open full-size provider legend"><img key={layer.id} src={layer.legendUrl} alt={`Provider color scale for ${layer.title}`} onError={() => setLegendError(true)} /></a>}</figure>}
        <nav className={styles.sourceLinks} aria-label="Selected layer sources"><a href={layer.sourceUrl} target="_blank" rel="noreferrer">Mission / source ↗</a><a href={layer.metadataUrl} target="_blank" rel="noreferrer">Layer metadata ↗</a><a href={worldviewUrl} target="_blank" rel="noreferrer">NASA Worldview ↗</a></nav>
        <details className={styles.limitation}><summary>How to read this layer</summary><p>{layer.limitation}</p><p>Source dates describe provider periods. Catalog availability and a loaded image do not verify complete Kansas coverage or scientific validity.</p></details>
        <div className={styles.explorerLink}><span>ALSO IN THE EXPLORER</span><Link href="/">GeoColor, infrared, water vapor, true color and modeled SMAP L4 soil moisture →</Link></div>
      </aside>
    </section>

    <section className={styles.discovery} aria-labelledby="satellite-discovery-heading"><div className={styles.discoveryIntro}><span className={styles.eyebrow}>Beyond the current map library</span><h2 id="satellite-discovery-heading">More ways to see Kansas</h2><p>Eight additional sources for water levels, lake blooms, plant stress and weather. These sources need map adapters or access setup before their observations can appear here.</p></div><div className={styles.discoveryList}>{SATELLITE_DISCOVERY_SOURCES.map(source => <details key={source.id}><summary><span>{source.title}</span><small>Map adapter pending</small></summary><div><p>{source.description}</p><dl><div><dt>Detail / sampling</dt><dd>{source.sampling}</dd></div><div><dt>Access</dt><dd>{source.access}</dd></div></dl><p className={styles.sourceLimitation}>{source.limitation}</p><nav aria-label={`${source.title} links`}><a href={source.sourceUrl} target="_blank" rel="noreferrer">Source ↗</a><a href={source.documentationUrl} target="_blank" rel="noreferrer">Documentation ↗</a></nav></div></details>)}</div></section>
    <footer className={styles.footer}><Link href="/">← Return to the Kansas Explorer</Link><p>Satellite imagery is external source context. Keep the source period, legend and local conditions in view.</p></footer>
  </main>;
}
