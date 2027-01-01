/**
 * National Weather Service alerts by the counties they name. Each alert carries SAME codes: a zero, the state FIPS code
 * and the county FIPS code ("020173" is Sedgwick County). Those codes place an alert in a county without its outline.
 */
export type CountyAlert = Readonly<{
  id: string; event: string; severity: string | null; headline: string | null; senderName: string | null;
  effective: string | null; onset: string | null;
  /** When the event is forecast to end, if the alert says. */
  ends: string | null;
  /** When this alert message lapses. */
  expires: string | null;
  /** Five-digit FIPS codes of the Kansas counties named; "20000" is the whole state. Empty when the alert names none. */
  counties: readonly string[];
}>;
export const WHOLE_STATE = "20000";

const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;

/** The alerts in an api.weather.gov active-alert collection. Tests and exercises are left out. */
export function parseCountyAlerts(features: readonly unknown[]): CountyAlert[] {
  return features.flatMap((candidate, index) => {
    const feature = record(candidate), p = record(feature.properties), event = text(p.event);
    if (!event || (text(p.status) ?? "Actual") !== "Actual" || p.messageType === "Cancel") return [];
    const same = record(p.geocode).SAME;
    const counties = Array.isArray(same) ? [...new Set(same.flatMap(code => typeof code === "string" && /^\d20\d{3}$/.test(code) ? [code.slice(1)] : []))] : [];
    return [{ id: text(p.id) ?? text(feature.id) ?? `alert-${index}`, event, severity: text(p.severity), headline: text(p.headline), senderName: text(p.senderName),
      effective: text(p.effective), onset: text(p.onset), ends: text(p.ends), expires: text(p.expires), counties }];
  });
}

const RANK: Record<string, number> = { Extreme: 0, Severe: 1, Moderate: 2, Minor: 3 };
const rank = (alert: CountyAlert) => RANK[alert.severity ?? ""] ?? 4;
/** Most severe first, for a list that has no room for all of them. */
export const byWeight = (a: CountyAlert, b: CountyAlert) => rank(a) - rank(b) || a.event.localeCompare(b.event);
/** Still in force at `now`: the event's end when given, otherwise the message's. An alert with neither is kept. */
export const alertInForce = (alert: CountyAlert, now: number) => {
  const until = Date.parse(alert.ends ?? alert.expires ?? "");
  return !Number.isFinite(until) || until > now;
};
/** The alerts in force that name a county, most severe first. */
export function alertsForCounty(alerts: readonly CountyAlert[], fips: string, now: number): CountyAlert[] {
  return alerts.filter(alert => alertInForce(alert, now) && (alert.counties.includes(fips) || alert.counties.includes(WHOLE_STATE)))
    .sort(byWeight);
}
