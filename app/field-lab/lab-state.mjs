// Which instrument is in hand, and how it is set. The address bar, copied links and the notebook all use this one form.
// A link never carries the answer: it opens the same place or months and waits for a guess.
/** @typedef {{ tool: 'drill', at: string }} DrillState */
/** @typedef {{ tool: 'rain', crop: string, from: number, to: number }} RainState */
export const LAB_TOOLS = Object.freeze(['drill', 'rain']);
const place = /^-?\d{1,3}(\.\d{1,6})?,-?\d{1,2}(\.\d{1,6})?$/, month = value => Number.isInteger(value) && value >= 0 && value <= 17;

/** Checks saved settings. Throws on anything the lab could not open. @param {any} state @returns {DrillState | RainState} */
export function validateLabState(state) {
  const keys = Object.keys(state ?? {}).sort().join();
  if (state?.tool === 'drill' && keys === 'at,tool' && typeof state.at === 'string' && place.test(state.at)) return { tool: 'drill', at: state.at };
  if (state?.tool === 'rain' && keys === 'crop,from,to,tool' && ['wheat', 'corn'].includes(state.crop) && month(state.from) && month(state.to) && state.from <= state.to) return { tool: 'rain', crop: state.crop, from: state.from, to: state.to };
  throw new Error('Unsupported Field Lab setting.');
}
/** @param {number} lon @param {number} lat @returns {DrillState} */
export const placeState = (lon, lat) => ({ tool: 'drill', at: `${Number(lon.toFixed(6))},${Number(lat.toFixed(6))}` });
/** @param {{ at: string }} state @returns {[number, number]} */
export const placeOf = state => { const [lon, lat] = state.at.split(',').map(Number); return [lon, lat]; };
/** @param {DrillState | RainState} state */
export const labSearch = state => state.tool === 'drill' ? `?tool=drill&at=${state.at}` : `?tool=rain&crop=${state.crop}&months=${state.from}-${state.to}`;

/** Reads an address. Anything missing or wrong falls back to the front screen or to the instrument as it first opens.
 * @param {string} search @returns {{ tool: 'drill' | 'rain' | null, state: DrillState | RainState | null }} */
export function readLab(search) {
  const params = new URLSearchParams(search), at = params.get('at'), asked = params.get('tool'), tool = asked === 'drill' || asked === 'rain' ? asked : at ? 'drill' : null, months = /^(\d{1,2})-(\d{1,2})$/.exec(params.get('months') ?? '');
  const attempt = (/** @type {any} */ state) => { try { return validateLabState(state); } catch { return null; } };
  return { tool, state: tool === 'drill' ? attempt({ tool, at }) : tool === 'rain' ? attempt({ tool, crop: params.get('crop') ?? 'wheat', from: months ? Number(months[1]) : 6, to: months ? Number(months[2]) : 17 }) : null };
}
