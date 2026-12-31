// Diverging color scales for the climate views. Kept apart from the climate table so client components can import
// them without bundling the table. Both arms get lighter and more saturated toward the extremes so that, on the dark
// page (#101923), a big departure stands out and a small one recedes toward the neutral gray midpoint.

/** Temperature departure, deg F: pale ice arm, neutral gray, orange arm, the colors of cold and heat in chart-colors.mjs. */
export const TEMP_EDGES = [-2, -1, -0.3, 0.3, 1, 2] as const;
export const TEMP_RAMP = ["#d9e4ff", "#8b98bd", "#474e63", "#383838", "#6b4630", "#c46a2c", "#ff9a4d"] as const;
export const TEMP_LABELS = ["2 °F or more cooler", "1 to 2 °F cooler", "0.3 to 1 °F cooler", "Within 0.3 °F", "0.3 to 1 °F warmer", "1 to 2 °F warmer", "2 °F or more warmer"] as const;

/** Palmer Drought Severity Index, NOAA's usual classes: dry orange arm, neutral gray, wet blue arm, the color of water. */
export const PDSI_EDGES = [-4, -3, -2, 2, 3, 4] as const;
export const PDSI_RAMP = ["#f0b45a", "#b8741a", "#5a4020", "#383838", "#24495c", "#2f86b0", "#8ad4f7"] as const;
export const PDSI_LABELS = ["Extreme drought (−4 or lower)", "Severe drought (−4 to −3)", "Moderate drought (−3 to −2)", "Near normal (−2 to 2)", "Moderately moist (2 to 3)", "Very moist (3 to 4)", "Extremely moist (4 or higher)"] as const;

/** Precipitation as a share of the county's 1901–2000 average: dry orange arm, neutral gray, wet blue arm, the color of water. */
export const RAIN_EDGES = [60, 80, 95, 105, 120, 140] as const;
export const RAIN_RAMP = PDSI_RAMP;
export const RAIN_LABELS = ["Under 60% of average", "60–80%", "80–95%", "95–105%", "105–120%", "120–140%", "140% or more"] as const;

/** Class index for a value against ascending edges: below the first edge is 0, at or above the last is edges.length. */
export function divergingClass(edges: readonly number[], value: number) {
  const index = edges.findIndex(edge => value < edge);
  return index === -1 ? edges.length : index;
}

/**
 * PDSI class. NOAA's dry classes are closed at their upper edge ("−3 or lower" is severe), so a value exactly at −4,
 * −3 or −2 belongs to the drier class; the wet side keeps divergingClass's rule (2 is moderately moist).
 */
export function pdsiClass(value: number) {
  const index = PDSI_EDGES.findIndex(edge => edge < 0 ? value <= edge : value < edge);
  return index === -1 ? PDSI_EDGES.length : index;
}

const signed = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1, signDisplay: "exceptZero" });
export const degreesDelta = (value: number) => `${signed.format(value).replace("-", "−")} °F`;
export const pdsiText = (value: number) => signed.format(value).replace("-", "−");

/**
 * River flow as a share of the gauge's own 1991–2020 median: the dry and wet arms of the drought scale. The edges are
 * symmetric on a ratio scale (80% and 125% are the same step down and up), because a river at half its usual flow
 * is as far from normal as one at double.
 */
export const FLOW_EDGES = [25, 50, 80, 125, 200, 400] as const;
export const FLOW_RAMP = PDSI_RAMP;
export const FLOW_LABELS = ["Under 25% of its 1991–2020 median", "25–50%", "50–80%", "80–125%", "125–200%", "200–400%", "400% or more"] as const;

/**
 * Water-table change since each well's 1961–1970 level, feet: the dry arm (the water fell) has four steps, because
 * falls run to 200 feet while rises stay small; the neutral gray midpoint is within 3 feet either way.
 */
export const GROUNDWATER_EDGES = [-80, -40, -15, -3, 3, 10] as const;
export const GROUNDWATER_RAMP = ["#f6d9a3", "#f0b45a", "#b8741a", "#5a4020", "#383838", "#24495c", "#2f86b0"] as const;
export const GROUNDWATER_LABELS = ["Fell 80 ft or more", "Fell 40–80 ft", "Fell 15–40 ft", "Fell 3–15 ft", "Within 3 ft", "Rose 3–10 ft", "Rose 10 ft or more"] as const;
/** Like pdsiClass: a fall of exactly 80, 40, 15 or 3 ft belongs to the larger-fall class its label names. */
export function groundwaterClass(value: number) {
  const index = GROUNDWATER_EDGES.findIndex(edge => edge < 0 ? value <= edge : value < edge);
  return index === -1 ? GROUNDWATER_EDGES.length : index;
}
