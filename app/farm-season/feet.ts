/** "97 feet". Used by the page and by its picture. */
export const feet = (value: number) => `${Math.round(value).toLocaleString("en-US")} ${Math.round(value) === 1 ? "foot" : "feet"}`;
