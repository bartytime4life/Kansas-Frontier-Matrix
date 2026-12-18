// Diverging color scales for the climate views. Kept apart from the climate table so client components can import
// them without bundling the table. Both arms get lighter and more saturated toward the extremes so that, on the dark
// page (#101923), a big departure stands out and a small one recedes toward the neutral gray midpoint.

/** Temperature departure, deg F: cool blue arm, neutral gray, warm red arm. */
export const TEMP_EDGES = [-2, -1, -0.3, 0.3, 1, 2] as const;
export const TEMP_RAMP = ["#7fb2ee", "#2f73c4", "#2a4a6e", "#383838", "#6b3a34", "#c94b40", "#f4a08f"] as const;
export const TEMP_LABELS = ["2 °F or more cooler", "1 to 2 °F cooler", "0.3 to 1 °F cooler", "Within 0.3 °F", "0.3 to 1 °F warmer", "1 to 2 °F warmer", "2 °F or more warmer"] as const;

/** Palmer Drought Severity Index, NOAA's usual classes: dry orange arm, neutral gray, wet teal arm. */
export const PDSI_EDGES = [-4, -3, -2, 2, 3, 4] as const;
export const PDSI_RAMP = ["#f0b45a", "#b8741a", "#5a4020", "#383838", "#1f4f4a", "#14937f", "#5fd3bd"] as const;
export const PDSI_LABELS = ["Extreme drought (−4 or lower)", "Severe drought (−4 to −3)", "Moderate drought (−3 to −2)", "Near normal (−2 to 2)", "Moderately moist (2 to 3)", "Very moist (3 to 4)", "Extremely moist (4 or higher)"] as const;

/** Precipitation as a share of the county's 1901–2000 average: dry orange arm, neutral gray, wet teal arm. */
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
