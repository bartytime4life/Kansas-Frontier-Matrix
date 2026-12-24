"use client";
import { createElement, useEffect, useState, type ComponentProps, type ElementType } from "react";

type Panels = typeof import("./explorer-panels");
let loaded: Panels | null = null;
let pending: Promise<Panels> | null = null;

// One download serves every panel. Several panels are always mounted, so it starts
// as soon as the page responds instead of holding up the first screen.
function loadPanels() {
  if (loaded) return Promise.resolve(loaded);
  if (!pending) pending = import("./explorer-panels").then(module => {
    loaded = module;
    return module;
  }).finally(() => { pending = null; });
  return pending;
}

function usePanels() {
  const [state, setState] = useState(() => ({ panels: loaded, failed: false }));
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (state.panels) return;
    let active = true;
    void loadPanels().then(
      panels => { if (active) setState({ panels, failed: false }); },
      () => { if (active) setState({ panels: null, failed: true }); },
    );
    return () => { active = false; };
  }, [state.panels, attempt]);
  return { ...state, retry: () => { setState({ panels: null, failed: false }); setAttempt(value => value + 1); } };
}

function PanelFailure({ label, retry }: { label: string; retry: () => void }) {
  return <div className="map-source-status"><p role="alert">{label} could not load. The map remains available.</p>
    <button type="button" onClick={retry}>Retry {label}</button></div>;
}

function panel<Name extends keyof Panels>(name: Name, label: string) {
  type Props = ComponentProps<Panels[Name]>;
  function LoadedPanel(props: Props) {
    const { panels, failed, retry } = usePanels();
    if (panels) return createElement(panels[name] as ElementType, props);
    return failed ? <PanelFailure label={label} retry={retry} /> : null;
  }
  LoadedPanel.displayName = `${name}Loader`;
  return LoadedPanel;
}

export const AtlasDisclosure = panel("AtlasDisclosure", "Place details");
export const TransportHistoryControl = panel("TransportHistoryControl", "Transport history");
export const EarthEngineComparisonPanel = panel("EarthEngineComparisonPanel", "Imagery comparison");
export const HazardCamera = panel("HazardCamera", "Hazard camera");
export const QuakeStudy = panel("QuakeStudy", "Earthquake details");
export const TornadoStudy = panel("TornadoStudy", "Tornado details");
export const CropMapInspector = panel("CropMapInspector", "Crop details");
export const CategoryMapDock = panel("CategoryMapDock", "Map tools");
export const GovernedWaterControl = panel("GovernedWaterControl", "Reviewed water controls");
export const GovernedWeatherControl = panel("GovernedWeatherControl", "Reviewed weather controls");
export const ArchiveLayerControl = panel("ArchiveLayerControl", "Archive layers");
export const BridgeRecordInspector = panel("BridgeRecordInspector", "Bridge records");
export const BlmPlssInspector = panel("BlmPlssInspector", "Land survey records");
export const ResearchPanel = panel("ResearchPanel", "Research");
export const GeologyPointExplorer = panel("GeologyPointExplorer", "Geology records");
export const SoilMoistureControl = panel("SoilMoistureControl", "Soil moisture controls");
export const CropCasmaControl = panel("CropCasmaControl", "Crop condition controls");
export const HistoricalTopoControl = panel("HistoricalTopoControl", "Historical maps");
export const EarthEngineDisplayControls = panel("EarthEngineDisplayControls", "Imagery controls");
export const LightningFlashLoop = panel("LightningFlashLoop", "Lightning flashes");
export const HydrologyObservatory = panel("HydrologyObservatory", "River gauges");

const AviationPanel = panel("AviationLayerControl", "Aviation controls");
// The aviation panel acts on a request number that changes after it mounts. Hand it the
// first numbers until the download lands, so a request made meanwhile still counts as a change.
export function AviationLayerControl(props: ComponentProps<Panels["AviationLayerControl"]>) {
  const { panels } = usePanels();
  const [first] = useState({ showRequest: props.showRequest, aircraftShowRequest: props.aircraftShowRequest });
  const [current, setCurrent] = useState(false);
  useEffect(() => {
    if (!panels || current) return;
    const frame = window.requestAnimationFrame(() => setCurrent(true));
    return () => window.cancelAnimationFrame(frame);
  }, [panels, current]);
  return <AviationPanel {...props} {...(current ? {} : first)} />;
}
