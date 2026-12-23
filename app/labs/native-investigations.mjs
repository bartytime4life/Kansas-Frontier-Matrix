import climate from './heat-and-rain/snapshot-manifest.json' with { type: 'json' };
import drought from './county-drought/snapshot-manifest.json' with { type: 'json' };
import soil from './soil-profile/snapshot-manifest.json' with { type: 'json' };
import air from './daily-air-quality/snapshot-manifest.json' with { type: 'json' };
import sunlight from './sunlight-and-sky/snapshot-manifest.json' with { type: 'json' };
import { SCIENCE_TOOLS, safeScienceContext, scienceSelectionPath } from '../science/science-handoff.mjs';
import { comparisonPlace } from '../science/compare/comparison-places.mjs';

// A saved native investigation holds public controls and declared display-file
// fingerprints, never observations, private attributes or a release decision.
const events = {weather:'kfm-climate-selection',drought:'kfm-drought-selection',soil:'kfm-soil-selection',air:'kfm-air-selection',sunlight:'kfm-sunlight-selection',comparison:'kfm-science-comparison-selection'};
export const NATIVE_INVESTIGATION_WORKSPACES = Object.freeze(SCIENCE_TOOLS.map(({id,label,path}) => Object.freeze({id,label,path,event:events[id]})));
const required = {
  weather: ['station','year','month','units','heat','wet','date','view','cornFrom','cornTo','event','eventDays'],
  drought: ['county','compare','from','to','level','threshold','wheatA','wheatB'],
  soil: ['station','year','month','depth','variable','date'], air: ['county','year','month','threshold','date'],
  sunlight: ['primary','comparison','year','month','date'], comparison: ['year','compare','place'],
};
export const nativeInvestigationWorkspace = workspace => NATIVE_INVESTIGATION_WORKSPACES.find(item => item.id === workspace);

export function validateNativeInvestigationState(workspace, state) {
  const tool = nativeInvestigationWorkspace(workspace);
  if (!tool || !state || typeof state !== 'object' || Array.isArray(state) || Object.getPrototypeOf(state) !== Object.prototype
    || required[workspace].some(key => !Object.hasOwn(state,key)) || Object.entries(state).some(([key,value]) =>
      !/^[a-zA-Z][\w-]{0,49}$/.test(key) || typeof value !== 'string' || value.length > 300)) throw new Error('Invalid native science investigation settings.');
  const query = new URLSearchParams(state), path = safeScienceContext(`${tool.path}?${query}`);
  if (!path) throw new Error('Unsupported native science investigation settings.');
  return Object.fromEntries(new URL(path,'https://kansasfrontiermatrix.com').searchParams);
}

export function nativeInvestigationState(workspace, selection) {
  const path = scienceSelectionPath(workspace, selection), params = new URL(path,'https://kansasfrontiermatrix.com').searchParams;
  if (workspace === 'comparison') params.set('place', selection.place);
  return validateNativeInvestigationState(workspace,Object.fromEntries(params));
}

export function nativeInvestigationPath(workspace, state, investigationId) {
  const tool = nativeInvestigationWorkspace(workspace), checked = validateNativeInvestigationState(workspace,state);
  const query = new URLSearchParams(checked);
  if (investigationId !== undefined) {
    if (typeof investigationId !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(investigationId)) throw new Error('Invalid investigation identifier.');
    query.set('investigation',investigationId);
  }
  return `${tool.path}?${query}`;
}

export function nativeSourceBindings(workspace, state) {
  const checked = validateNativeInvestigationState(workspace,state), bindings = {};
  const add = (id,descriptor) => {
    if (!descriptor || !/^[a-f0-9]{64}$/.test(descriptor.sha256)) throw new Error('The selected science source fingerprint is unavailable.');
    bindings[id] = descriptor.sha256;
  };
  if (workspace === 'weather') add(`weather-${checked.station.toLowerCase()}`,climate.stations.find(item=>item.id===checked.station));
  if (workspace === 'drought') add('county-drought',drought.snapshot);
  if (workspace === 'soil') add(`soil-${checked.station}`,soil.stations.find(item=>item.id===checked.station));
  if (workspace === 'air') add('daily-air-quality',air.snapshot);
  if (workspace === 'sunlight') for (const id of new Set([checked.primary,checked.comparison])) add(`sunlight-${id}`,sunlight.points.find(item=>item.id===id));
  if (workspace === 'comparison') {
    const place = comparisonPlace(checked.place);
    if (!place) throw new Error('Unknown comparison area.');
    add(`weather-${place.climateId.toLowerCase()}`,climate.stations.find(item=>item.id===place.climateId));
    add('county-drought',drought.snapshot); add('daily-air-quality',air.snapshot);
    add(`sunlight-${place.sunlightId}`,sunlight.points.find(item=>item.id===place.sunlightId));
  }
  return bindings;
}
