"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
import { Notice } from "../notice";
import { satelliteImageStateAfterData, type SatelliteImageState } from "./satellite-image-state";
import { selectSatellitePeriod, type SatelliteTimeRequest } from "./satellite-selection";
import { readSatelliteView, serializeSatelliteCamera, setSatelliteViewParams, satelliteShareUrl, type SatelliteCamera, type SatelliteViewState } from "./satellite-view";
import { satellitePlaybackPeriods, SATELLITE_PLAYBACK_COUNTS, SATELLITE_PLAYBACK_HOLD_MS } from "./satellite-playback";

const INITIAL_LAYER = "VIIRS_NOAA20_CorrectedReflectance_TrueColor";
const BOUNDARY_LAYER = "satellite-library-kansas";
const MAP_START_TIMEOUT_MS = 20000;
const RASTER_TIMEOUT_MS = 30000;
const KANSAS_BOUNDS: [[number, number], [number, number]] = [[-102.1, 36.9], [-94.5, 40.1]];
const GROUPS = [...new Set(SATELLITE_LIBRARY_LAYERS.map(layer => layer.group))];
type RasterOwner = { map: MapLibreMap; sourceId: string; layerId: string; dispose: () => void };
type PlaybackSession = { generation: number; layerId: string; periods: readonly string[]; index: number; loadedTime: string | null; timer: number | undefined };
type PlaybackProgress = { running: boolean; index: number; total: number; message: string };

function replaceSelectionUrl(layer: string, time: string | undefined, view: SatelliteViewState) {
  const url = new URL(window.location.href);
  url.searchParams.set("layer", layer);
  if (time) url.searchParams.set("time", time); else url.searchParams.delete("time");
  url.search = setSatelliteViewParams(url.searchParams, view).toString();
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

function mapCamera(instance: MapLibreMap): SatelliteCamera | null {
  const center = instance.getCenter();
  const serialized = serializeSatelliteCamera({ longitude: center.lng, latitude: center.lat, zoom: instance.getZoom(), bearing: instance.getBearing(), pitch: instance.getPitch() });
  return serialized ? readSatelliteView(new URLSearchParams({ view: serialized })).camera : null;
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
  const [copyStatus, setCopyStatus] = useState<"" | "copying" | "copied" | "manual" | "unavailable">("");
  const [copyFallback, setCopyFallback] = useState("");
  const [playbackCount, setPlaybackCount] = useState(12);
  const [playbackProgress, setPlaybackProgress] = useState<PlaybackProgress | null>(null);
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const rasterRef = useRef<RasterOwner | null>(null);
  const requestedTime = useRef<SatelliteTimeRequest | null>(null);
  const manualRefresh = useRef(false);
  const availabilityGeneration = useRef(0);
  const mapGeneration = useRef(0);
  const rasterGeneration = useRef(0);
  const opacityRef = useRef(90);
  const viewRef = useRef<SatelliteViewState>({ camera: null, opacity: 90 });
  const selectionRef = useRef({ layerId: INITIAL_LAYER, time: "", verified: false, checking: true });
  const availabilityRef = useRef<SatelliteAvailability | null>(null);
  const applyingView = useRef(false);
  const copyGeneration = useRef(0);
  const mounted = useRef(true);
  const restoredOnce = useRef(false);
  const playbackRef = useRef<PlaybackSession | null>(null);
  const playbackGeneration = useRef(0);
  const layer = satelliteLibraryLayer(layerId)!;
  const validAvailability = availability?.layerId === layerId ? availability : null;
  const selectedTime = validAvailability?.times.includes(time) ? time : "";
  const timeIndex = validAvailability?.times.indexOf(selectedTime) ?? -1;
  const playbackPlan = satellitePlaybackPeriods(validAvailability?.times ?? [], selectedTime, playbackCount);
  const worldviewUrl = `https://worldview.earthdata.nasa.gov/?l=${encodeURIComponent(layerId)}${selectedTime ? `&t=${encodeURIComponent(selectedTime)}` : ""}&v=-104,35,-92,42`;
  const clearCopy = useCallback(() => { copyGeneration.current += 1; setCopyStatus(""); setCopyFallback(""); }, []);
  const persistUrl = useCallback(() => {
    const current = selectionRef.current;
    replaceSelectionUrl(current.layerId, current.verified ? current.time : undefined, viewRef.current);
  }, []);
  const pausePlayback = useCallback((message = "") => {
    const session = playbackRef.current;
    playbackGeneration.current += 1;
    if (session) {
      window.clearTimeout(session.timer); playbackRef.current = null;
      setPlaybackProgress({ running: false, index: session.index, total: session.periods.length, message: message || "Playback paused." });
    } else if (!message) setPlaybackProgress(null);
  }, []);
  const showPlaybackFrame = useCallback((session: PlaybackSession, index: number) => {
    const current = selectionRef.current;
    if (!mounted.current || playbackRef.current !== session || playbackGeneration.current !== session.generation) return;
    const next = session.periods[index];
    if (!next || current.checking || current.layerId !== session.layerId || !availabilityRef.current?.times.includes(next)) {
      pausePlayback("Playback paused because the selected source changed."); return;
    }
    session.index = index; session.loadedTime = null; window.clearTimeout(session.timer); session.timer = undefined;
    clearCopy(); selectionRef.current = { layerId: session.layerId, time: next, verified: true, checking: false };
    rasterGeneration.current += 1; rasterRef.current?.dispose();
    setImageState("loading"); setTime(next); setDateNote(""); persistUrl();
    setPlaybackProgress({ running: true, index, total: session.periods.length, message: "" });
  }, [clearCopy, pausePlayback, persistUrl]);
  const playbackImageLoaded = useCallback((frameTime: string) => {
    const session = playbackRef.current;
    if (!session || session.generation !== playbackGeneration.current || session.loadedTime === frameTime
      || session.periods[session.index] !== frameTime || selectionRef.current.time !== frameTime || selectionRef.current.layerId !== session.layerId) return;
    session.loadedTime = frameTime;
    session.timer = window.setTimeout(() => {
      session.timer = undefined;
      if (!mounted.current || playbackRef.current !== session || playbackGeneration.current !== session.generation) return;
      if (document.visibilityState === "hidden") { pausePlayback("Playback paused while this tab is hidden."); return; }
      if (session.index + 1 === session.periods.length) {
        playbackRef.current = null; playbackGeneration.current += 1;
        setPlaybackProgress({ running: false, index: session.index, total: session.periods.length, message: "History finished at the selected end period." });
      } else showPlaybackFrame(session, session.index + 1);
    }, SATELLITE_PLAYBACK_HOLD_MS);
  }, [pausePlayback, showPlaybackFrame]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false; copyGeneration.current += 1; playbackGeneration.current += 1;
      window.clearTimeout(playbackRef.current?.timer); playbackRef.current = null;
    };
  }, []);

  useEffect(() => {
    const visibility = () => { if (document.visibilityState === "hidden") pausePlayback("Playback paused while this tab is hidden."); };
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, [pausePlayback]);

  useEffect(() => {
    const restore = () => {
      pausePlayback();
      const wasRestored = restoredOnce.current;
      restoredOnce.current = true;
      const query = new URLSearchParams(window.location.search);
      const restored = satelliteLibraryLayer(query.get("layer"));
      const restoredView = readSatelliteView(query);
      clearCopy(); viewRef.current = restoredView; opacityRef.current = restoredView.opacity; setOpacity(restoredView.opacity);
      const instance = mapRef.current;
      if (instance) {
        applyingView.current = true;
        try {
          const camera = restoredView.camera;
          if (camera) instance.jumpTo({ center: [camera.longitude, camera.latitude], zoom: camera.zoom, bearing: camera.bearing, pitch: camera.pitch });
          else instance.fitBounds(KANSAS_BOUNDS, { padding: 35, duration: 0 });
        } finally { applyingView.current = false; }
      }
      const nextLayer = restored?.id ?? INITIAL_LAYER;
      const nextTime = restored ? query.get("time") : null;
      const pendingTime = requestedTime.current?.time ?? (selectionRef.current.verified ? selectionRef.current.time : null);
      if (wasRestored && selectionRef.current.checking && selectionRef.current.layerId === nextLayer && pendingTime === nextTime) return;
      const cached = availabilityRef.current;
      if (!selectionRef.current.checking && cached?.layerId === nextLayer && nextTime && cached.times.includes(nextTime)) {
        if (selectionRef.current.time !== nextTime) { rasterGeneration.current += 1; rasterRef.current?.dispose(); setImageState("idle"); }
        selectionRef.current = { layerId: nextLayer, time: nextTime, verified: true, checking: false };
        setTime(nextTime); setDateNote("");
        return;
      }
      availabilityGeneration.current += 1;
      rasterGeneration.current += 1;
      rasterRef.current?.dispose();
      // A time from an unknown layer cannot authorize a default product's date.
      requestedTime.current = restored && query.get("time") ? { time: query.get("time")!, origin: "shared" } : null;
      manualRefresh.current = false;
      availabilityRef.current = null;
      selectionRef.current = { layerId: nextLayer, time: "", verified: false, checking: true };
      setAvailability(null); setTime(""); setImageState("idle"); setLoading(true);
      setAvailabilityError(""); setDateNote(""); setLegendError(false);
      setLayerId(nextLayer);
      setAttempt(value => value + 1); setHydrated(true);
    };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [clearCopy, pausePlayback]);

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
      pausePlayback("Playback paused because provider dates are unavailable.");
      availabilityRef.current = null; selectionRef.current = { layerId, time: "", verified: false, checking: false };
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
        availabilityRef.current = value;
        selectionRef.current = { layerId, time: selected.time ?? "", verified: Boolean(selected.time), checking: false };
        clearCopy();
        setAvailability(value); setTime(selected.time ?? ""); setDateNote(selected.note);
        if (selected.time) persistUrl();
      })
      .catch((error: unknown) => {
        if (!isCurrent()) return;
        pausePlayback("Playback paused because provider dates are unavailable.");
        availabilityRef.current = null; selectionRef.current = { layerId, time: "", verified: false, checking: false };
        setAvailability(null);
        setAvailabilityError(error instanceof Error ? error.message : "Provider dates are unavailable. Try again shortly.");
      })
      .finally(() => { window.clearTimeout(timeout); if (isCurrent()) setLoading(false); });
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, [hydrated, layerId, attempt, layer, clearCopy, persistUrl, pausePlayback]);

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
        instance.off("style.load", onLoad); instance.off("load", onLoad); instance.off("moveend", onMoveEnd); instance.off("error", onError); instance.off("webglcontextlost", onContextLost);
        if (mapRef.current === instance) mapRef.current = null;
        instance.remove();
      }
    };
    const fail = (message: string) => {
      if (!isCurrent()) return;
      pausePlayback("Playback paused because the map is unavailable.");
      stop(); setMapReady(false); setMapError(message);
    };
    const onMoveEnd = () => {
      if (!isCurrent() || !instance || mapRef.current !== instance || applyingView.current) return;
      const camera = mapCamera(instance);
      if (!camera) return;
      if (serializeSatelliteCamera(camera) !== serializeSatelliteCamera(viewRef.current.camera)) clearCopy();
      viewRef.current = { camera, opacity: opacityRef.current }; persistUrl();
    };
    const onLoad = () => { if (isCurrent()) { window.clearTimeout(timeout); setMapReady(true); onMoveEnd(); } };
    const onError = (event: { error: { message: string }; sourceId?: string }) => { if (isCurrent() && event.sourceId === "streets") setBasemapError(true); };
    const onContextLost = () => fail("The map lost its graphics connection. Restart the map or open this layer in NASA Worldview.");
    const timeout = window.setTimeout(() => fail("The map took too long to start. Restart the map or open this layer in NASA Worldview."), MAP_START_TIMEOUT_MS);
    void loadMapLibre().then(runtime => {
      if (!isCurrent() || !mapContainer.current) return;
      runtime.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs"); runtime.setWorkerCount(1);
      const camera = viewRef.current.camera;
      instance = new runtime.Map({
        container: mapContainer.current,
        minZoom: 2, maxZoom: 17,
        ...(camera ? { center: [camera.longitude, camera.latitude] as [number, number], zoom: camera.zoom, bearing: camera.bearing, pitch: camera.pitch } : { center: [-98.3, 38.5] as [number, number], zoom: 5.6, bounds: KANSAS_BOUNDS, fitBoundsOptions: { padding: 35 } }),
        attributionControl: { compact: true },
        style: { version: 8, sources: {
          streets: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>' },
          [ORIENTATION_SOURCE_ID]: orientationSource(),
        }, layers: [
          { id: "background", type: "background", paint: { "background-color": "#172330" } },
          { id: "streets", type: "raster", source: "streets", paint: { "raster-opacity": 0.48, "raster-saturation": -0.7 } },
          { id: BOUNDARY_LAYER, type: "line", source: ORIENTATION_SOURCE_ID, filter: ["==", ["get", "role"], "outline"], paint: { "line-color": "#f0cf80", "line-width": 1.5, "line-opacity": 0.9 } },
        ] },
      });
      mapRef.current = instance;
      instance.addControl(new runtime.NavigationControl({ showCompass: false }), "top-right");
      instance.addControl(new runtime.ScaleControl({ unit: "metric" }), "bottom-left");
      // The satellite picture does not wait for the street names beneath it, which can be slow or missing.
      instance.on("style.load", onLoad); instance.on("load", onLoad); instance.on("moveend", onMoveEnd); instance.on("error", onError); instance.on("webglcontextlost", onContextLost);
      resize = new ResizeObserver(() => { if (isCurrent()) instance?.resize(); });
      resize.observe(mapContainer.current);
    }).catch(() => fail("This browser could not start the satellite map. Restart it or continue with the provider links below."));
    return stop;
  }, [mapAttempt, clearCopy, persistUrl, pausePlayback]);

  useEffect(() => {
    const instance = mapRef.current;
    if (!instance || !mapReady || !selectedTime || loading || availabilityError) return;
    rasterRef.current?.dispose();
    const generation = ++rasterGeneration.current;
    const sourceId = `satellite-library-image-${generation}`;
    const rasterId = `${sourceId}-raster`;
    let active = true;
    let failed = false;
    let genuineTileLoaded = false;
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
        genuineTileLoaded = true;
        setImageState(previous => isCurrent() && !failed ? satelliteImageStateAfterData(previous, sourceId, event) : previous);
        // Static views may show their first genuine tile. Playback waits for
        // the visible source to finish and keeps its deadline while waiting.
        if (!playbackRef.current) window.clearTimeout(timeout);
      }
      if (genuineTileLoaded && event.isSourceLoaded === true) {
        window.clearTimeout(timeout);
        playbackImageLoaded(selectedTime);
      }
    };
    const onError = (event: { error: { message: string }; sourceId?: string }) => {
      if (!isCurrent() || event.sourceId !== sourceId) return;
      pausePlayback("Playback paused: coverage is incomplete or unavailable. Retry imagery or open the provider viewer.");
      failed = true; window.clearTimeout(timeout); setImageState("partial");
    };
    rasterRef.current = { map: instance, sourceId, layerId: rasterId, dispose };
    queueMicrotask(() => { if (isCurrent() && !failed) setImageState(previous => previous === "idle" ? "loading" : previous); });
    instance.on("sourcedata", onData); instance.on("error", onError);
    const timeout = window.setTimeout(() => {
      if (!isCurrent()) return;
      pausePlayback("Playback paused: imagery took too long to load. Retry imagery or open the provider viewer.");
      failed = true; setImageState("partial"); dispose();
    }, RASTER_TIMEOUT_MS);
    try {
      instance.addSource(sourceId, { type: "raster", tiles: [satelliteTilePath(layer.id, selectedTime)], tileSize: 256, maxzoom: layer.maxZoom, attribution: layer.attribution });
      instance.addLayer({ id: rasterId, type: "raster", source: sourceId, paint: { "raster-opacity": opacityRef.current / 100, "raster-fade-duration": 0 } }, BOUNDARY_LAYER);
    } catch {
      failed = true; dispose();
      queueMicrotask(() => { if (sameSelection()) { pausePlayback("Playback paused because imagery is unavailable. Retry imagery or open the provider viewer."); setImageState("partial"); } });
    }
    return dispose;
  }, [mapReady, mapAttempt, rasterAttempt, layer, selectedTime, loading, availabilityError, pausePlayback, playbackImageLoaded]);

  useEffect(() => {
    const owner = rasterRef.current;
    if (mapReady && owner && mapRef.current === owner.map && owner.map.getLayer(owner.layerId)) owner.map.setPaintProperty(owner.layerId, "raster-opacity", opacity / 100);
  }, [opacity, mapReady]);

  const chooseLayer = (id: string) => {
    if (!satelliteLibraryLayer(id) || id === layerId) return;
    pausePlayback();
    availabilityGeneration.current += 1; rasterGeneration.current += 1; rasterRef.current?.dispose();
    requestedTime.current = selectedTime ? { time: selectedTime, origin: "layer", previousPeriod: layer.period } : null;
    manualRefresh.current = false;
    clearCopy(); availabilityRef.current = null; selectionRef.current = { layerId: id, time: "", verified: false, checking: true };
    setAvailability(null); setTime(""); setLoading(true); setAvailabilityError(""); setImageState("idle"); setDateNote(""); setLegendError(false);
    setLayerId(id); persistUrl();
  };
  const chooseTime = (next: string) => {
    if (loading || !validAvailability?.times.includes(next) || next === time) return;
    pausePlayback();
    clearCopy(); selectionRef.current = { layerId, time: next, verified: true, checking: false };
    rasterGeneration.current += 1; rasterRef.current?.dispose(); setImageState("loading"); setTime(next); setDateNote(""); persistUrl();
  };
  const checkDates = (refresh: boolean) => {
    if (loading) return;
    pausePlayback();
    availabilityGeneration.current += 1; rasterGeneration.current += 1; rasterRef.current?.dispose();
    requestedTime.current = selectedTime ? { time: selectedTime, origin: "refresh" } : requestedTime.current;
    manualRefresh.current = refresh;
    clearCopy(); selectionRef.current = { ...selectionRef.current, checking: true };
    setLoading(true); setAvailabilityError(""); setDateNote(""); setImageState("idle"); setLegendError(false); setAttempt(value => value + 1);
  };
  const retryImage = () => { pausePlayback(); rasterGeneration.current += 1; rasterRef.current?.dispose(); setImageState("idle"); setRasterAttempt(value => value + 1); };
  const restartMap = () => {
    pausePlayback();
    clearCopy();
    rasterGeneration.current += 1; rasterRef.current?.dispose(); setMapReady(false); setMapError(""); setBasemapError(false); setImageState("idle"); setMapAttempt(value => value + 1);
  };
  const changeOpacity = (value: string) => {
    const next = readSatelliteView(new URLSearchParams({ opacity: value })).opacity;
    if (next === opacityRef.current) return;
    clearCopy(); opacityRef.current = next; viewRef.current = { ...viewRef.current, opacity: next }; setOpacity(next); persistUrl();
  };
  const copyView = async () => {
    pausePlayback();
    const current = selectionRef.current;
    if (!current.verified || current.checking || !current.time) return;
    const instance = mapRef.current;
    if (instance) {
      const camera = mapCamera(instance);
      if (camera) { viewRef.current = { camera, opacity: opacityRef.current }; persistUrl(); }
    }
    const generation = ++copyGeneration.current;
    const isCurrent = () => mounted.current && copyGeneration.current === generation;
    setCopyStatus("copying"); setCopyFallback("");
    let url: string;
    try { url = satelliteShareUrl(window.location.href, current.layerId, current.time, viewRef.current); }
    catch { if (isCurrent()) setCopyStatus("unavailable"); return; }
    try {
      if (typeof navigator === "undefined" || typeof navigator.clipboard?.writeText !== "function") throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(url);
      if (isCurrent()) setCopyStatus("copied");
    } catch {
      if (isCurrent()) { setCopyFallback(url); setCopyStatus("manual"); }
    }
  };
  const playHistory = () => {
    if (playbackRef.current) { pausePlayback("Playback paused."); return; }
    if (loading || !mapReady || mapError || availabilityError || imageState === "partial" || document.visibilityState === "hidden" || playbackPlan.length < 2) return;
    const current = selectionRef.current;
    if (!current.verified || current.checking || current.layerId !== layerId || current.time !== selectedTime) return;
    const session: PlaybackSession = { generation: ++playbackGeneration.current, layerId, periods: playbackPlan, index: 0, loadedTime: null, timer: undefined };
    playbackRef.current = session; showPlaybackFrame(session, 0);
  };
  const imageStatus = loading ? "Checking provider dates…" : availabilityError ? "Satellite imagery unavailable" : mapError ? "No map yet" : !mapReady ? "Preparing the map…" : imageState === "partial" ? "Coverage incomplete or unavailable" : imageState === "loaded" ? "Source image loaded · coverage may contain gaps" : selectedTime ? "Loading the selected period…" : "Choose an available period";

  return <main className={`kfm-look ${styles.library}`}>
    <header className={`kfm-start ${styles.header}`}>
      <h1>Satellite library</h1><p>See Kansas from above on the day you pick: clouds, land, water and light.</p><p className="kfm-small">{SATELLITE_LIBRARY_LAYERS.length} dated layers · NASA GIBS and mission partners</p>
    </header>

    <section className={styles.workspace} aria-label="Satellite layer viewer">
      <div className={styles.mapColumn}>
        <div className={styles.mapHeading}><span>{layer.group}</span><h2>{layer.title}</h2>{layer.archive && <span className={styles.archive}>Historical archive</span>}</div>
        <div className={styles.mapFrame}>
          <div className={styles.map} ref={mapContainer} role="region" aria-label={`${layer.title} satellite map over Kansas`} />
          <div className={styles.mapDate}><span className={styles.onPhone}>{layer.title}</span><span className={styles.onComputer}>Picture date</span><strong>{selectedTime ? satelliteTimeLabel(layer, selectedTime) : loading ? "Checking available dates…" : "Date unavailable"}</strong></div>
          <button type="button" className={styles.fit} disabled={!mapReady} onClick={() => mapRef.current?.fitBounds(KANSAS_BOUNDS, { padding: 35, duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 450 })}>Fit Kansas</button>
          {mapError && <div className={styles.mapFallback}><strong>The map didn’t start</strong><p>{mapError}</p><button type="button" onClick={restartMap}>Restart map</button><a href={worldviewUrl} target="_blank" rel="noreferrer">View in NASA Worldview ↗</a></div>}
        </div>
        <div className={styles.mapStatus} role="status" aria-live="polite" aria-atomic="true" data-state={availabilityError || mapError || imageState === "partial" ? "warning" : "default"}><i aria-hidden="true" /><span>{imageStatus}</span>{imageState === "partial" && <><button type="button" onClick={retryImage}>Retry imagery</button>{timeIndex > 0 && <button type="button" onClick={() => chooseTime(validAvailability!.times[timeIndex - 1])}>Show the picture before</button>}</>}</div>
        {availabilityError && <Notice kind="error" title="The satellite dates can't be loaded right now" actions={<><button type="button" onClick={() => checkDates(true)}>Check dates again</button><a href={worldviewUrl} target="_blank" rel="noreferrer">Open provider viewer ↗</a></>}>{availabilityError}</Notice>}
        <p className={`kfm-small ${styles.coverageNote}`}>Blank areas can be clouds, or places the satellite missed. They do not mean nothing was there.{basemapError && " Some street names are unavailable; the Kansas outline remains visible."}</p>
        <div className={styles.timeline}>
          <label className={styles.field} htmlFor="satellite-date"><span>Source date / period</span><select id="satellite-date" value={selectedTime} disabled={!validAvailability || loading} onChange={event => chooseTime(event.target.value)}>{!selectedTime && <option value="">{loading ? "Checking dates…" : "No verified date"}</option>}{validAvailability && [...validAvailability.times].reverse().map(date => <option key={date} value={date}>{satelliteTimeLabel(layer, date)}</option>)}</select></label>
          <div className={styles.dateButtons}><button type="button" disabled={!validAvailability || timeIndex <= 0 || loading} onClick={() => validAvailability && chooseTime(validAvailability.times[timeIndex - 1])} aria-label="Previous available satellite period">← Previous</button><button type="button" disabled={!validAvailability || timeIndex < 0 || timeIndex >= validAvailability.times.length - 1 || loading} onClick={() => validAvailability && chooseTime(validAvailability.times[timeIndex + 1])} aria-label="Next available satellite period">Next →</button></div>
        </div>
        <details className={styles.more}><summary>Play the days, check for newer ones, or send this view</summary>
        <div className={styles.playback}><div className={styles.playbackControls}><button type="button" onClick={playHistory} disabled={!playbackProgress?.running && (loading || !mapReady || Boolean(mapError) || Boolean(availabilityError) || imageState === "partial" || playbackPlan.length < 2)} aria-pressed={Boolean(playbackProgress?.running)}>{playbackProgress?.running ? "Pause" : "Play history"}</button><label htmlFor="satellite-playback-count">Recent periods<select id="satellite-playback-count" value={playbackCount} onChange={event => { const count = Number(event.target.value); if (SATELLITE_PLAYBACK_COUNTS.some(value => value === count)) { pausePlayback(); setPlaybackCount(count); } }}>{SATELLITE_PLAYBACK_COUNTS.map(count => <option key={count} value={count}>Up to {count}</option>)}</select></label><span role="status" aria-live="polite" aria-atomic="true">{playbackProgress?.running ? `Frame ${playbackProgress.index + 1} of ${playbackProgress.total} · ${satelliteTimeLabel(layer, selectedTime)}` : playbackProgress?.message}</span></div><p>Each picture stays for 2 seconds. The days between pictures can differ.</p></div>
        <div className={styles.catalogCheck}><button type="button" onClick={() => checkDates(true)} disabled={loading} aria-busy={loading}>{loading ? "Checking dates…" : "Refresh dates"}</button><p>{validAvailability ? <>Provider catalog checked <time dateTime={validAvailability.checkedAt}>{validAvailability.checkedAt.slice(0, 19).replace("T", " ")} UTC</time></> : "Provider catalog has not been verified."}<span>This looks for newer dates.</span></p></div>
        <div className={styles.shareView}><button type="button" onClick={copyView} disabled={loading || !selectedTime || copyStatus === "copying"} aria-busy={copyStatus === "copying"}>Copy view link</button><span role="status" aria-live="polite">{copyStatus === "copying" ? "Copying view link…" : copyStatus === "copied" ? "View link copied." : copyStatus === "manual" ? "Select and copy the link below." : copyStatus === "unavailable" ? "The view link could not be prepared. Check the layer and date." : ""}</span>{copyFallback && <label>Satellite view link<input type="url" readOnly value={copyFallback} onFocus={event => event.currentTarget.select()} onClick={event => event.currentTarget.select()} /></label>}</div>
        </details>
        {dateNote && <p className={styles.inlineNote} role="status">{dateNote}</p>}
        {validAvailability && <p className={`kfm-small ${styles.dateNote}`}>{validAvailability.note} {validAvailability.times.length} recent advertised {validAvailability.times.length === 1 ? "period" : "periods"} available.</p>}
      </div>

      <aside className={styles.controls} aria-label="Layer choices and source information">
        <label className={styles.field} htmlFor="satellite-layer"><span>Choose a satellite layer</span><select id="satellite-layer" value={layerId} onChange={event => chooseLayer(event.target.value)}>{GROUPS.map(group => <optgroup key={group} label={group}>{SATELLITE_LIBRARY_LAYERS.filter(item => item.group === group).map(item => <option key={item.id} value={item.id}>{item.title}{item.archive ? " · archive" : ""}</option>)}</optgroup>)}</select></label>
        <p className={styles.description}>{layer.description}</p>
        <label className={styles.opacity} htmlFor="satellite-opacity"><span>Satellite opacity <output htmlFor="satellite-opacity">{opacity}%</output></span><input id="satellite-opacity" type="range" min="0" max="100" step="5" value={opacity} onChange={event => changeOpacity(event.target.value)} /></label>
        <dl className={styles.facts}><div><dt>How sharp</dt><dd>{layer.sampling}</dd></div><div><dt>How often</dt><dd>{layer.cadence}</dd></div><div><dt>Provider</dt><dd>{layer.attribution}</dd></div></dl>
        {/* Native provider color scales retain their original pixels and do not need an image optimization service. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {layer.legendUrl && <figure className={styles.legend}><figcaption>Provider legend</figcaption>{legendError ? <p>The legend image is unavailable. <a href={layer.colorMapUrl ?? layer.metadataUrl} target="_blank" rel="noreferrer">Open provider color scale ↗</a></p> : <a href={layer.legendUrl} target="_blank" rel="noreferrer" title="Open full-size provider legend"><img key={layer.id} src={layer.legendUrl} alt={`Provider color scale for ${layer.title}`} onError={() => setLegendError(true)} /></a>}</figure>}
        <nav className={styles.sourceLinks} aria-label="Selected layer sources"><a href={layer.sourceUrl} target="_blank" rel="noreferrer">Mission / source ↗</a><a href={layer.metadataUrl} target="_blank" rel="noreferrer">Layer metadata ↗</a><a href={worldviewUrl} target="_blank" rel="noreferrer">NASA Worldview ↗</a></nav>
        <details className={styles.limitation}><summary>How to read this layer</summary><p>{layer.limitation}</p><p>A picture may not cover all of Kansas on its date.</p></details>
        <div className={styles.explorerLink}><span>Also on the map</span><Link href="/?map=expert">Live clouds, infrared, water vapor and soil moisture on the expert map →</Link></div>
      </aside>
    </section>

    <section className={styles.discovery} aria-labelledby="satellite-discovery-heading"><div className={styles.discoveryIntro}><span className="kfm-over">Not here yet</span><h2 id="satellite-discovery-heading">More ways to see Kansas</h2><p>Eight more sources, for water levels, lake blooms, plant stress and weather. You can open each at its own website.</p></div><div className={styles.discoveryList}>{SATELLITE_DISCOVERY_SOURCES.map(source => <details key={source.id}><summary><span>{source.title}</span><small>Not on this map yet</small></summary><div><p>{source.description}</p><dl><div><dt>How sharp</dt><dd>{source.sampling}</dd></div><div><dt>Access</dt><dd>{source.access}</dd></div></dl><p className={styles.sourceLimitation}>{source.limitation}</p><nav aria-label={`${source.title} links`}><a href={source.sourceUrl} target="_blank" rel="noreferrer">Source ↗</a><a href={source.documentationUrl} target="_blank" rel="noreferrer">Documentation ↗</a></nav></div></details>)}</div></section>
    <footer className={styles.footer}><Link href="/?map=expert">← Return to the expert map</Link><p>Read a picture together with its date and its color key.</p></footer>
  </main>;
}
