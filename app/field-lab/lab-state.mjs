// Which instrument is in hand, and how it is set. The address bar, copied links and the notebook all use this one form.
// A link never carries the answer: it opens the same place, months, mud, size or river and waits for a guess.
/** The Drill: a place, whether to carry on down the deep hole beside it (the nearest one, or the nearest with its rock named), and whether to look at the mine near it. Or one of
 * the three mines the drill can break into. */
/** @typedef {{ tool: 'drill', at: string, deep?: true | 'named', land?: true } | { tool: 'drill', mine: 'salt' | 'coal' | 'lead' }} DrillState */
/** @typedef {{ tool: 'rain', crop: string, from: number, to: number }} RainState */
/** @typedef {{ tool: 'microscope', depth: number, deal: number }} MicroscopeState */
/** @typedef {{ tool: 'seismograph', size: number }} SeismographState */
/** @typedef {{ tool: 'river', gauge: string }} RiverState */
/** @typedef {{ tool: 'storms' }} StormsState */
/** The Loom: a place and the two things to weave, or the towns' first digits. */
/** @typedef {{ tool: 'loom', place: string, a: string, b: string }} LoomState */
/** @typedef {{ tool: 'loom', spool: 'towns' }} TownsState */
/** The Field Kit: a measurement made outdoors. The link opens the experiment and never holds what was measured. */
/** @typedef {{ tool: 'shadow' | 'stars' }} KitState */
/** @typedef {DrillState | RainState | MicroscopeState | SeismographState | RiverState | StormsState | LoomState | TownsState | KitState} LabState */
/** @typedef {LabState['tool']} LabTool */
/** @type {readonly LabTool[]} */
export const LAB_TOOLS = Object.freeze(['drill', 'rain', 'microscope', 'seismograph', 'river', 'storms', 'loom', 'shadow', 'stars']);
/** The two that are done outdoors. They stand below the seven tools. @param {string | null} tool @returns {tool is KitState['tool']} */
export const isKit = tool => tool === 'shadow' || tool === 'stars';
/** What the notebook calls the records behind each instrument. */
export const SOURCE_NAMES = Object.freeze({ drill: 'field-lab-logs', rain: 'field-lab-rain', microscope: 'field-lab-pollen', seismograph: 'field-lab-earthquakes', river: 'field-lab-rivers', storms: 'field-lab-tornadoes', loom: 'field-lab-loom', shadow: 'field-kit-towns', stars: 'field-kit-stars' });
const place = /^-?\d{1,3}(\.\d{1,6})?,-?\d{1,2}(\.\d{1,6})?$/, month = value => Number.isInteger(value) && value >= 0 && value <= 17, thing = value => typeof value === 'string' && /^[a-z-]{3,16}$/.test(value), whole = (value, from, to) => Number.isInteger(value) && value >= from && value <= to;

/** Checks saved settings. Throws on anything the lab could not open. @param {any} state @returns {LabState} */
export function validateLabState(state) {
  const keys = Object.keys(state ?? {}).sort().join();
  if (state?.tool === 'drill' && keys === 'at,tool' && typeof state.at === 'string' && place.test(state.at)) return { tool: 'drill', at: state.at };
  if (state?.tool === 'drill' && keys === 'at,deep,tool' && (state.deep === true || state.deep === 'named') && typeof state.at === 'string' && place.test(state.at)) return { tool: 'drill', at: state.at, deep: state.deep };
  if (state?.tool === 'drill' && keys === 'at,land,tool' && state.land === true && typeof state.at === 'string' && place.test(state.at)) return { tool: 'drill', at: state.at, land: true };
  if (state?.tool === 'drill' && keys === 'mine,tool' && ['salt', 'coal', 'lead'].includes(state.mine)) return { tool: 'drill', mine: state.mine };
  if (state?.tool === 'rain' && keys === 'crop,from,to,tool' && ['wheat', 'corn'].includes(state.crop) && month(state.from) && month(state.to) && state.from <= state.to) return { tool: 'rain', crop: state.crop, from: state.from, to: state.to };
  if (state?.tool === 'microscope' && keys === 'deal,depth,tool' && whole(state.depth, 218, 1919) && whole(state.deal, 1, 999)) return { tool: 'microscope', depth: state.depth, deal: state.deal };
  if (state?.tool === 'seismograph' && keys === 'size,tool' && [3, 3.5, 4, 4.5].includes(state.size)) return { tool: 'seismograph', size: state.size };
  if (state?.tool === 'river' && keys === 'gauge,tool' && typeof state.gauge === 'string' && /^\d{8,15}$/.test(state.gauge)) return { tool: 'river', gauge: state.gauge };
  if (state?.tool === 'storms' && keys === 'tool') return { tool: 'storms' };
  if (isKit(state?.tool) && keys === 'tool') return { tool: state.tool };
  if (state?.tool === 'loom' && keys === 'spool,tool' && state.spool === 'towns') return { tool: 'loom', spool: 'towns' };
  if (state?.tool === 'loom' && keys === 'a,b,place,tool' && typeof state.place === 'string' && /^20(\d{3})?$/.test(state.place) && thing(state.a) && thing(state.b) && state.a !== state.b) return { tool: 'loom', place: state.place, a: state.a, b: state.b };
  throw new Error('Unsupported Field Lab setting.');
}
/** @param {number} lon @param {number} lat @param {'deep' | 'named' | 'land'} [further] @returns {DrillState} */
export const placeState = (lon, lat, further) => ({ tool: 'drill', at: `${Number(lon.toFixed(6))},${Number(lat.toFixed(6))}`, ...(further === 'deep' ? { deep: /** @type {const} */ (true) } : further === 'named' ? { deep: /** @type {const} */ ('named') } : further === 'land' ? { land: /** @type {const} */ (true) } : {}) });
/** @param {'salt' | 'coal' | 'lead'} mine @returns {DrillState} */
export const mineState = mine => ({ tool: 'drill', mine });
/** @param {{ at: string }} state @returns {[number, number]} */
export const placeOf = state => { const [lon, lat] = state.at.split(',').map(Number); return [lon, lat]; };
/** @param {LabState} state */
export function labSearch(state) {
  switch (state.tool) {
    case 'drill': return 'mine' in state ? `?tool=drill&mine=${state.mine}` : `?tool=drill&at=${state.at}${state.deep ? `&deep=${state.deep === 'named' ? 'named' : 1}` : state.land ? '&land=1' : ''}`;
    case 'rain': return `?tool=rain&crop=${state.crop}&months=${state.from}-${state.to}`;
    case 'microscope': return `?tool=microscope&depth=${state.depth}&deal=${state.deal}`;
    case 'seismograph': return `?tool=seismograph&size=${state.size}`;
    case 'river': return `?tool=river&gauge=${state.gauge}`;
    case 'loom': return 'spool' in state ? '?tool=loom&spool=towns' : `?tool=loom&place=${state.place}&with=${state.a}.${state.b}`;
    default: return `?tool=${state.tool}`;
  }
}

/** Reads an address. Anything missing or wrong falls back to the front screen or to the instrument as it first opens.
 * @param {string} search @returns {{ tool: LabTool | null, state: LabState | null }} */
export function readLab(search) {
  const params = new URLSearchParams(search), at = params.get('at'), asked = params.get('tool'), tool = LAB_TOOLS.find(item => item === asked) ?? (at ? 'drill' : null), months = /^(\d{1,2})-(\d{1,2})$/.exec(params.get('months') ?? '');
  const attempt = (/** @type {any} */ state) => { try { return validateLabState(state); } catch { return null; } };
  switch (tool) {
    case 'drill': return { tool, state: attempt(params.get('mine') ? { tool, mine: params.get('mine') } : { tool, at, ...(params.get('deep') === '1' ? { deep: true } : params.get('deep') === 'named' ? { deep: 'named' } : params.get('land') === '1' ? { land: true } : {}) }) };
    case 'rain': return { tool, state: attempt({ tool, crop: params.get('crop') ?? 'wheat', from: months ? Number(months[1]) : 6, to: months ? Number(months[2]) : 17 }) };
    case 'microscope': return { tool, state: attempt({ tool, depth: Number(params.get('depth') ?? NaN), deal: Number(params.get('deal') ?? 1) }) };
    case 'seismograph': return { tool, state: attempt({ tool, size: Number(params.get('size') ?? NaN) }) };
    case 'river': return { tool, state: attempt({ tool, gauge: params.get('gauge') }) };
    case 'storms': case 'shadow': case 'stars': return { tool, state: { tool } };
    case 'loom': { const [a, b] = (params.get('with') ?? '').split('.'); return { tool, state: attempt(params.get('spool') ? { tool, spool: params.get('spool') } : { tool, place: params.get('place'), a, b }) }; }
    default: return { tool: null, state: null };
  }
}
