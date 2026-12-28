import type { Map as GLMap } from "./maplibre-seam";

export type GlobeViewpoint = "earth" | "continent" | "kansas";
export const GLOBE_VIEWPOINTS = {
  earth: { label: "Whole Earth", center: [-98.38, 25] as [number, number], zoom: 0.6, bearing: 0, pitch: 0 },
  continent: { label: "North America", center: [-100, 40] as [number, number], zoom: 2.2, bearing: 0, pitch: 0 },
  kansas: { label: "Kansas study area", center: [-98.38, 38.48] as [number, number], zoom: 5.45, bearing: 0, pitch: 0 },
} as const;

// An upright screen needs more room north and south, or the limits would cut Kansas off at both sides.
const upright = typeof window !== "undefined" && window.innerHeight > window.innerWidth * 1.1;
export const REGIONAL_NAVIGATION_BOUNDS: [[number, number], [number, number]] = upright ? [[-104.8, 30], [-92, 46]] : [[-104.8, 34.8], [-92, 42.2]];

// Screen symbols are display cues, not geographic footprints. At a whole-Earth
// view Kansas spans only a few pixels, so fixed-size glows and borders would
// cover neighboring states. Keep the cues small until the study area grows.
export const GLOBE_OVERVIEW_SIZE_STOPS = [
  [0, 0], [2, 0.08], [4, 0.22], [7, 0.7], [10, 1],
] as const;

export function globeOverviewSizeScale(zoom: number): number {
  if (!Number.isFinite(zoom)) return 0;
  for (let index = 1; index < GLOBE_OVERVIEW_SIZE_STOPS.length; index += 1) {
    const [upperZoom, upperScale] = GLOBE_OVERVIEW_SIZE_STOPS[index];
    const [lowerZoom, lowerScale] = GLOBE_OVERVIEW_SIZE_STOPS[index - 1];
    if (zoom <= upperZoom) return lowerScale + (upperScale - lowerScale) * Math.max(0, (zoom - lowerZoom) / (upperZoom - lowerZoom));
  }
  return 1;
}

/** Canvas overlays do not receive MapLibre's globe horizon clipping. */
export function onVisibleGlobeHemisphere(center: { lng: number; lat: number }, [longitude, latitude]: readonly number[]): boolean {
  if (![center.lng, center.lat, longitude, latitude].every(Number.isFinite)) return false;
  const radians = Math.PI / 180;
  const cosAngle = Math.sin(center.lat * radians) * Math.sin(latitude * radians)
    + Math.cos(center.lat * radians) * Math.cos(latitude * radians) * Math.cos((longitude - center.lng) * radians);
  return cosAngle > 0;
}

/** Keep MapLibre's zoom expression outermost while sizing provider symbols on
 * the globe. Input data expressions remain intact, including magnitude cues. */
export function globeOverviewPaintSize(base: number | unknown[]): number | unknown[] {
  const multiply = (value: unknown, scale: number) => typeof value === "number" ? value * scale : ["*", scale, value];
  if (Array.isArray(base) && base[0] === "interpolate" && Array.isArray(base[2]) && base[2][0] === "zoom" && base[3] === 4) {
    const first = base[4];
    return ["interpolate", ["linear"], ["zoom"], 0, 0, 2, multiply(first, 0.08), 4, multiply(first, 0.22), ...base.slice(5)];
  }
  return ["interpolate", ["linear"], ["zoom"], ...GLOBE_OVERVIEW_SIZE_STOPS.flatMap(([zoom, scale]) => [zoom, multiply(base, scale)])];
}

type NavigationMap = Pick<GLMap, "getMaxBounds" | "getMinZoom" | "setMaxBounds" | "setMinZoom" | "jumpTo">;
type NavigationLease = { users:Set<symbol>;bounds:ReturnType<GLMap["getMaxBounds"]>;minZoom:number;originalProjection:"globe"|"mercator";projection:"globe"|"mercator" };
const navigationLeases=new WeakMap<NavigationMap,NavigationLease>();
function setNavigationLimits(map:NavigationMap,minZoom:number,bounds:Parameters<GLMap["setMaxBounds"]>[0]){
  if(map.getMinZoom()!==minZoom)map.setMinZoom(minZoom);
  // With terrain, MapLibre retains a requested camera transform across setters.
  // setMinZoom uses that copy, while setMaxBounds writes the live transform.
  // Complete the public camera transaction before changing its bounds so a later
  // padding/projection update cannot copy the old regional bounds back in.
  map.jumpTo({});map.setMaxBounds(bounds);
}

/** A bounded camera presentation may need space outside regional navigation
 * limits to put its observed route beside a dock. Data/query bounds never change.
 * Projection updates record their intent while the camera owns this lease. */
export function leaseProjectionNavigation(map:NavigationMap&Pick<GLMap,"getProjection">){
  let lease=navigationLeases.get(map);
  if(!lease){const projection=map.getProjection()?.type==="globe"?"globe":"mercator";lease={users:new Set(),bounds:map.getMaxBounds(),minZoom:map.getMinZoom(),originalProjection:projection,projection};navigationLeases.set(map,lease);setNavigationLimits(map,0,null);}
  const token=Symbol("camera-navigation");lease.users.add(token);const owned=lease;
  return()=>{if(!owned.users.delete(token)||owned.users.size)return;navigationLeases.delete(map);
    if(owned.projection!==owned.originalProjection){applyProjectionNavigationLimits(map,owned.projection);return;}
    setNavigationLimits(map,owned.minZoom,owned.bounds??null);
  };
}

// Projection is a display choice. This never expands a provider query or recipe AOI.
export function applyProjectionNavigationLimits(map: NavigationMap, projection: "globe" | "mercator") {
  const lease=navigationLeases.get(map);if(lease){lease.projection=projection;return;}
  const bounds = map.getMaxBounds();
  if (projection === "globe") {
    if(bounds||map.getMinZoom()!==0)setNavigationLimits(map,0,null);
  } else {
    if (map.getMinZoom()!==4||!bounds || bounds.getWest() !== REGIONAL_NAVIGATION_BOUNDS[0][0] || bounds.getSouth() !== REGIONAL_NAVIGATION_BOUNDS[0][1] || bounds.getEast() !== REGIONAL_NAVIGATION_BOUNDS[1][0] || bounds.getNorth() !== REGIONAL_NAVIGATION_BOUNDS[1][1]) setNavigationLimits(map,4,REGIONAL_NAVIGATION_BOUNDS);
  }
}

export type GlobeCameraReading = {
  longitude: number; latitude: number; zoom: number; bearing: number; pitch: number;
  projection: "globe" | "mercator" | "unknown"; sampledAt: string;
  styleLoaded: boolean; tilesLoaded: boolean;
};

export function readGlobeCamera(map: Pick<GLMap, "getCenter" | "getZoom" | "getBearing" | "getPitch" | "getProjection" | "isStyleLoaded" | "areTilesLoaded">, now = new Date()): GlobeCameraReading | null {
  try {
    const center = map.getCenter();
    const zoom = map.getZoom(), bearing = map.getBearing(), pitch = map.getPitch();
    if (![center.lng, center.lat, zoom, bearing, pitch].every(Number.isFinite) || Math.abs(center.lat) > 90) return null;
    const projection = map.getProjection()?.type;
    return {
      longitude: ((center.lng + 180) % 360 + 360) % 360 - 180, latitude: center.lat,
      zoom, bearing, pitch, sampledAt: now.toISOString(),
      projection: projection === "globe" ? "globe" : projection === undefined || projection === "mercator" ? "mercator" : "unknown",
      styleLoaded: map.isStyleLoaded() === true, tilesLoaded: map.areTilesLoaded() === true,
    };
  } catch { return null; }
}

/** Perspective silhouette of a sphere at zero pitch, in CSS pixels.
 * MapLibre 6.9 globe_utils.ts uses R = worldSize / (2π cos(latitude)).
 * With focal length f, the tangent limb projects at r = f R / √(f² + 2fR).
 * Invert for R, leaving 10% margin on each side of the shorter dimension.
 * This is a framing model, never a physical altitude or map scale bar. */
export function earthFrameZoom(width: number, height: number, latitude: number, fov: number): number {
  if (![width, height, latitude, fov].every(Number.isFinite) || width <= 0 || height <= 0
      || Math.abs(latitude) >= 85 || fov <= 0 || fov >= 90) return GLOBE_VIEWPOINTS.earth.zoom;
  const radius = 0.4 * Math.min(width, height);
  const focal = height / (2 * Math.tan(fov * Math.PI / 360));
  const ratio = radius / focal;
  const sphere = radius * (Math.hypot(1, ratio) + ratio);
  const zoom = Math.log2(sphere * 2 * Math.PI * Math.cos(latitude * Math.PI / 180) / 512);
  return Math.max(0, Math.min(3.5, zoom));
}

/** One zoom stop doubles projected linear scale at fixed latitude. */
export function scaleTravelMs(start: number, end: number): number {
  const stops = Math.abs(end - start);
  return Number.isFinite(stops) ? Math.round(Math.min(6000, 700 + 330 * stops)) : 420;
}

/** Ease in and out without spending most of a long zoom at either endpoint. */
export function scaleTravelEase(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x - Math.sin(2 * Math.PI * x) / (2 * Math.PI);
}

type RegionalCamera = { center: [number, number]; zoom: number; bearing: number; pitch: number };

/** Stay in the current projection until the camera is level. Inbound, first
 * approach the remembered region on the globe, before reapplying maxBounds.
 * Only a completed ease may advance. stop() also fires moveend. */
export function approachProjectionChange(map: GLMap, returning: boolean, region: RegionalCamera, commit: () => void): boolean {
  const start = map.getZoom();
  const zoom = returning ? region.zoom : Math.min(start, 9);
  if (!returning && map.getPitch() < 1 && start <= zoom) return false;
  let complete = false;
  const finish = () => {
    map.off("remove", cancel);
    if (complete) commit();
  };
  const cancel = () => { map.off("moveend", finish); };
  map.once("remove", cancel);
  map.once("moveend", finish);
  try {
    map.easeTo({
      center: region.center, zoom, bearing: region.bearing, pitch: 0,
      duration: scaleTravelMs(start, zoom), essential: false,
      easing: (t) => {
        complete = t >= 1;
        return scaleTravelEase(t);
      },
    });
  } catch (error) {
    cancel();
    map.off("remove", cancel);
    throw error;
  }
  return true;
}
