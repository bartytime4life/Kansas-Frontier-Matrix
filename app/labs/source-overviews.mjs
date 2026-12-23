import overviews from './source-overviews.json' with {type:'json'};
import {defaultStudySelection} from './source-studies.mjs';

export function getStudyOverview(study,selection=defaultStudySelection(study)){
 const key=selection?study+':'+selection:study;
 return Object.hasOwn(overviews.entries,key)?overviews.entries[key]:null;
}
export const overviewChart=(overview,chartId=overview?.primaryChartId)=>overview?.charts.find(chart=>chart.id===chartId)||null;
