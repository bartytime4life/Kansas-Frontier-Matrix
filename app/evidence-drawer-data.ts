import type { OfficialContextId } from "./live-context";
import { safeTrailPlaceRecordUrl } from "./trail-place-record";

export type DrawerAttribute = Readonly<{ label: string; value: string; href?: string }>;

/** A selected KDOT bridge: the full inventory record is read for that one bridge (kdot-bridges.ts). */
const BRIDGE_FIELDS: readonly (readonly [string, string])[] = [["highlight", "Stands out"], ["carries", "Carries"], ["crosses", "Crosses"], ["location", "Location note"], ["county", "County"],
  ["builtLabel", "Built"], ["rebuilt", "Rebuilt"], ["structureType", "Material and design"], ["lengthLabel", "Length"], ["lanesLabel", "Lanes"], ["trafficLabel", "Traffic"],
  ["status", "Recorded status"], ["loadPosting", "Load posting class"], ["historic", "Historic designation"], ["condition", "Recorded condition ratings"],
  ["sufficiencyLabel", "KDOT sufficiency rating"], ["inspected", "Last inspection"], ["owner", "Owner"], ["network", "Road system"], ["structureId", "KDOT structure number"]];

const FIELDS: Readonly<Record<OfficialContextId | "registry" | "basemap", readonly (readonly [string, string])[]>> = {
  "census-congress-119": [["district", "District number · 0 means at-large"], ["geoid", "Census GEOID"], ["congress", "Congress"], ["sourceDay", "Selected calendar day"], ["termStart", "Term start · calendar day"], ["termEndExclusive", "Term end · exclusive"], ["basis", "Boundary basis"], ["sourceRevision", "Historical source revision"], ["sourceSha256", "Source SHA-256"], ["sourceDatum", "Source datum"], ["vintage", "Boundary vintage"], ["displayScale", "Display scale"], ["retrievedAt", "Retrieved · UTC"]],
  "deflock-alpr": [["reportCount", "Mapped reports in cell"], ["gridDegrees", "Generalized cell size · degrees"], ["upstreamUpdatedAt", "OSM database time · not observation time"], ["retrievedAt", "Retrieved · UTC"], ["license", "Data license"]],
  "kgs-aquifer-alluvial": [["classLabel", "Provider range \u00b7 feet"], ["period", "Source period"]],
  "kgs-aquifer-dakota": [["classLabel", "Provider range \u00b7 feet"], ["period", "Source period"]],
  "kgs-aquifer-glacial-drift": [["classLabel", "Provider range \u00b7 feet"], ["period", "Source period"]],
  "kgs-aquifer-high-plains": [["classLabel", "Provider range \u00b7 feet"], ["period", "Source period"]],
  "kgs-aquifer-ozark": [["classLabel", "Provider range \u00b7 feet"], ["period", "Source period"]],
  "kgs-aquifer-osage": [["classLabel", "Provider range \u00b7 feet"], ["period", "Source period"]],
  "kgs-aquifer-flint-hills": [["classLabel", "Provider range \u00b7 feet"], ["period", "Source period"]],
  "kgs-water-table": [["classLabel", "Provider range \u00b7 feet"], ["period", "Source period"]],
  "kgs-saturated-thickness": [["classLabel", "Provider range \u00b7 feet"], ["period", "Source period"]],
  "kgs-depth-to-water": [["classLabel", "Provider range \u00b7 feet"], ["period", "Source period"]],
  "kgs-monitoring-wells": [["LOCAL_WELL", "Local well"], ["USGS_ID", "USGS identifier"], ["recordUrl", "KGS well record"], ["period", "Edition"]],

  "census-counties": [["geoid", "County GEOID"], ["name", "County"], ["vintage", "Census edition"], ["population", "Population count"], ["housingUnits", "Housing units"], ["landSquareMiles", "Land · sq mi"], ["peoplePerSquareMile", "People per sq mi of land"], ["densityGroup", "Kansas density group"], ["waterSquareMiles", "Water · sq mi"]],
  "usgs-streamflow": [["stationId", "USGS station"], ["displayValue", "Discharge at frame"], ["observedAt", "Observed at"], ["approvalStatus", "USGS status"], ["trend", "Trend at frame"]],
  "noaa-nwps-gauges": [["lid", "NOAA gauge"], ["observedValue", "Observed value"], ["observedUnit", "Observed unit"], ["observedAt", "Observed at"], ["forecastValue", "Forecast value"], ["forecastUnit", "Forecast unit"], ["forecastAt", "Forecast valid at"], ["floodCategory", "Provider flood category"]],
  "usgs-earthquakes": [["magnitude", "Magnitude"], ["magnitudeType", "Magnitude type"], ["depthKilometers", "Depth · km"], ["observedAt", "Event time"], ["updatedAt", "Provider update"], ["reviewStatus", "Review status"], ["eventType", "Event type"], ["place", "Place"]],
  "noaa-hms-smoke": [["density", "Smoke density category"], ["start", "Valid from"], ["end", "Valid through"], ["satellite", "Satellite"], ["artifact", "Provider artifact"]],
  "nasa-gibs-fire-points": [["acquiredAt", "Acquired · UTC"], ["sourceDay", "Detection source day · UTC"], ["latitude", "Pixel center latitude · degrees"], ["longitude", "Pixel center longitude · degrees"], ["frpMw", "Fire radiative power · MW"], ["confidence", "Detection confidence"], ["hotSpotType", "Inferred hot-spot type"], ["brightnessI4Kelvin", "Brightness I-4 · K"], ["brightnessI5Kelvin", "Brightness I-5 · K"], ["scanKm", "Along-scan pixel · km"], ["trackKm", "Along-track pixel · km"], ["dayNight", "Day or night"], ["satellite", "Satellite"], ["instrument", "Instrument"], ["processingVersion", "Processing version"], ["providerUid", "Provider UID"], ["retrievedAt", "Retrieved · UTC"]],
  "nifc-fire-reports": [["incidentType", "Reported incident type"], ["reportState", "Report state"], ["discoveryAt", "Discovered · UTC"], ["modifiedAt", "Last modified · UTC"], ["reportedOutAt", "Reported out · UTC"], ["county", "County"], ["reportedAcres", "Reported area · acres"], ["percentContained", "Reported containment · %"], ["reportedCause", "Reported cause"], ["jurisdiction", "Jurisdiction"], ["protectingAgency", "Protecting agency"], ["uniqueFireIdentifier", "Interagency fire ID"], ["irwinId", "IRWIN record ID"], ["latitude", "Reported latitude"], ["longitude", "Reported longitude"], ["retrievedAt", "Retrieved · UTC"]],
  "raspberry-shake-stations": [["network", "Network"], ["station", "Station"], ["elevationMeters", "Elevation · m"], ["startTime", "Station start"], ["endTime", "Station end"], ["dataRole", "Data role"], ["waveformAvailability", "Waveform availability"]],
  "nws-alerts": [["event", "Event"], ["severity", "Severity"], ["urgency", "Urgency"], ["certainty", "Certainty"], ["headline", "Headline"], ["zoneName", "Zone"], ["effective", "Effective"], ["expires", "Expires"], ["senderName", "Issuer"]],
  "fema-disaster-declarations": [["disasterNumber", "FEMA disaster number"], ["declarationType", "Declaration type"], ["incidentType", "Incident type"], ["designatedArea", "Designated area"], ["declarationAt", "Declaration date"], ["incidentBeginAt", "Incident began"], ["incidentEndAt", "Incident ended"], ["countyGeoid", "2020 county GEOID"], ["geometryRole", "Map geometry meaning"], ["retrievedAt", "Retrieved · UTC"]],
  "kdot-bridges-state": BRIDGE_FIELDS,
  "kdot-bridges-local": BRIDGE_FIELDS,
  "kdot-bridges-historic": BRIDGE_FIELDS,
  "kdot-bridges-old": BRIDGE_FIELDS,
  "kdot-bridges-closed": BRIDGE_FIELDS,
  "kdot-roads-1918": [],
  "kdot-roads": [], "kdot-rail-active": [], "kdot-rail-abandoned": [], "fema-flood-zones": [],
  "blm-plss-townships": [], "blm-plss-sections": [], "blm-plss-intersected": [],
  "blm-mlrs-leases-authorized": [], "blm-mlrs-leases-closed": [],
  "usgs-3dhp-hydrography": [], "usgs-wbd-watersheds": [], "noaa-nwm-analysis": [], "noaa-nwm-short-range": [], "nasa-firms-active-fire": [], "noaa-goes-geocolor": [], "usgs-3dep-hillshade": [], "usgs-3dep-slope": [], "nws-radar": [], "nws-forecast-wind": [], "nasa-lightning-climatology": [], "noaa-lightning-density": [],
  "noaa-spc-fire-weather": [], "noaa-cpc-drought-outlook": [], "usgs-padus-lands": [],
  "uswtdb-wind-turbines": [["started", "Began providing power"], ["project", "Project"], ["projectSize", "Whole project"], ["county", "County"], ["maker", "Maker"], ["model", "Model"], ["capacity", "Turbine capacity"], ["totalHeight", "Height to blade tip"], ["hubHeight", "Hub height"], ["rotorDiameter", "Rotor diameter"], ["retrofit", "Partly rebuilt since"], ["locationConfidence", "Location check"], ["attributeConfidence", "Confidence in the details"], ["imageDate", "Imagery date"], ["caseId", "Database number"], ["retrievedAt", "Retrieved · UTC"]],
  "nps-nrhp-places": [["resourceType", "Resource type"], ["landmarkLabel", "Designation"], ["city", "City"], ["county", "County"], ["certified", "Listed (certification date)"], ["refnum", "NRIS reference number"], ["vicinity", "Location precision"], ["recordUrl", "National Archives record"], ["dataRole", "Data role"]],
  "nrcs-ssurgo-soils": [],
  "kdwp-wildlife-areas": [["otherName", "Other name"], ["areaType", "Area type"], ["huntingAccess", "Hunting access"], ["accessRestrictions", "Access restrictions"], ["recordUrl", "KDWP page"], ["dataRole", "Data role"], ["retrievedAt", "Retrieved · UTC"]],
  "nps-trail-places": [["otherName", "Other name"], ["place", "Place"], ["trails", "Trails"], ["certified", "Status"], ["history", "Why it matters"], ["recordUrl", "NPS or partner page"], ["dataRole", "Data role"], ["retrievedAt", "Retrieved · UTC"]],
  "nps-historic-trails": [["trailName", "Trail"], ["segment", "Route segment"], ["otherName", "Other name"], ["designation", "Status"], ["mapAccuracy", "Mapped accuracy"], ["dataRole", "Data role"], ["retrievedAt", "Retrieved · UTC"]],
  "kdwp-wiha-access": [["areaId", "WIHA area"], ["contractReference", "Public contract reference"], ["notes", "KDWP public note"], ["notesStatus", "Note handling"], ["fieldsStatus", "Other field handling"], ["county", "County"], ["acres", "Acres"], ["species", "Species"], ["archeryOnly", "Archery"], ["dataRole", "Data role"], ["retrievedAt", "Retrieved · UTC"]],
  registry: [["displayElevationFt", "Display elevation · ft"], ["relativeHeightM", "Relative height · m"], ["smokeDensity", "Smoke density"], ["watershedClass", "Watershed class"], ["settlementClass", "Settlement class"], ["transportMode", "Transport mode"], ["habitatClass", "Habitat class"], ["faunaClass", "Fauna class"], ["floraClass", "Flora class"], ["fireClass", "Fire class"], ["hazardClass", "Hazard class"], ["consentPosture", "Consent posture"], ["tileLabel", "Tile label"], ["displayLabel", "Display label"]],
  basemap: [["name", "Name"], ["name:en", "English name"], ["class", "Map class"], ["type", "Map type"], ["ref", "Reference"]],
};

/** Only already public, explicitly selected properties can become drawer data. */
export const drawerArtifactAttributes = (source: OfficialContextId | "registry" | "basemap", properties: unknown): readonly DrawerAttribute[] => {
  if (!properties || typeof properties !== "object" || Array.isArray(properties)) return [];
  const record = properties as Record<string, unknown>;
  return FIELDS[source].flatMap(([key, label]) => {
    const raw = record[key];
    if (source === "nps-trail-places" && key === "recordUrl") {
      const href = safeTrailPlaceRecordUrl(raw);
      return href ? [{ label, value: href, href }] : [];
    }
    const maximum = source === "nps-trail-places" && key === "history" ? 900 : 240;
    const value = typeof raw === "number" && Number.isFinite(raw) ? raw.toLocaleString("en-US", { maximumFractionDigits: 3 })
      : typeof raw === "string" ? raw.trim().slice(0, maximum) : "";
    return value !== "" ? [{ label, value }] : [];
  });
};

type StageSample = Readonly<{ observedAt: string; value: number | null; unit: string; approvalStatus: string | null; qualifiers: readonly string[] }>;
export type UsgsStageDetail = Readonly<{
  stationId: string; name: string; county: string | null; huc: string | null;
  drainageArea: number | null; contributingDrainageArea: number | null;
  siteTypeCode: string | null; latitude: number; longitude: number;
  queryStart: string; queryEnd: string; retrievedAt: string;
  partial: boolean; truncated: boolean; observationCount: number;
  latest: StageSample | null; recent: readonly StageSample[];
}>;

const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const optionalText = (value: unknown, maximum = 240) => typeof value === "string" && value.length <= maximum ? value : null;
const optionalNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
const iso = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));

/** Parse only the fixed station/00065 contract returned by the existing Site adapter. */
export const parseUsgsStageDetail = (payload: unknown, expectedStationId: string): UsgsStageDetail => {
  if (!/^USGS-\d{8,15}$/.test(expectedStationId) || !object(payload)
    || payload.kind !== "usgs-streamflow-bundle" || payload.mode !== "station" || payload.parameterCode !== "00065"
    || !iso(payload.queryStart) || !iso(payload.queryEnd) || !iso(payload.retrievedAt)
    || !Array.isArray(payload.stations) || payload.stations.length !== 1
    || !Array.isArray(payload.observations) || payload.observations.length > 20_000
    || typeof payload.partial !== "boolean" || typeof payload.truncated !== "boolean") {
    throw new Error("The USGS gauge-height response was invalid.");
  }
  const station = payload.stations[0];
  if (!object(station) || station.stationId !== expectedStationId || station.agencyCode !== "USGS"
    || !optionalText(station.name) || optionalNumber(station.latitude) === null || optionalNumber(station.longitude) === null) {
    throw new Error("The USGS station metadata did not match the selected gauge.");
  }
  const samples: StageSample[] = payload.observations.map((item: unknown) => {
    if (!object(item) || item.stationId !== expectedStationId || item.parameterCode !== "00065"
      || !iso(item.observedAt) || optionalText(item.unit, 64) === null
      || item.value !== null && optionalNumber(item.value) === null
      || item.approvalStatus !== null && optionalText(item.approvalStatus, 80) === null
      || !Array.isArray(item.qualifiers) || item.qualifiers.length > 16
      || !item.qualifiers.every((qualifier: unknown) => optionalText(qualifier, 80) !== null)) {
      throw new Error("The USGS gauge-height observations were invalid.");
    }
    return { observedAt: item.observedAt as string, value: item.value as number | null, unit: item.unit as string,
      approvalStatus: item.approvalStatus as string | null, qualifiers: item.qualifiers as string[] };
  }).sort((left, right) => Date.parse(right.observedAt) - Date.parse(left.observedAt));
  return {
    stationId: expectedStationId, name: station.name as string,
    county: optionalText(station.county), huc: optionalText(station.huc, 40),
    drainageArea: optionalNumber(station.drainageArea), contributingDrainageArea: optionalNumber(station.contributingDrainageArea),
    siteTypeCode: optionalText(station.siteTypeCode, 40), latitude: station.latitude as number, longitude: station.longitude as number,
    queryStart: payload.queryStart, queryEnd: payload.queryEnd, retrievedAt: payload.retrievedAt,
    partial: payload.partial, truncated: payload.truncated, observationCount: samples.length,
    latest: samples.find((sample) => sample.value !== null) ?? null, recent: samples.slice(0, 8),
  };
};
