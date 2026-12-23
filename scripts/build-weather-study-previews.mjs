// Deterministic card lenses derived from verified existing station snapshots.
// No network refresh, invented values or new source admission occurs here.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import manifest from '../app/labs/heat-and-rain/snapshot-manifest.json' with {type:'json'};
import {validateSnapshot,analyseClimate,analyseCornHeat} from '../app/labs/heat-and-rain/climate-model.mjs';
import {analyseClimateEvents} from '../app/labs/heat-and-rain/climate-events.mjs';
import {climateEventGuideReport,cornHeatGuideReport} from '../app/labs/guided-report-model.mjs';
export function buildWeatherStudyPreviews(){
 const d=manifest.stations.find(d=>d.id==='USW00003928'),raw=readFileSync(new URL('../public'+d.url,import.meta.url));
 if(createHash('sha256').update(raw).digest('hex')!==d.sha256)throw Error('Weather preview source fingerprint mismatch.');
 const snapshot=validateSnapshot(JSON.parse(raw),d),selection={station:d.id,year:2025,month:0,units:'metric',heat:32.2,wet:1,date:'2025-01-01',view:'heat',event:'heat',eventDays:2,cornFrom:'2025-04-01',cornTo:'2025-10-31'};
 const events=analyseClimateEvents(analyseClimate(snapshot,{year:2025,heatC:32.2,wetMm:1}),{kind:'heat',minimumDays:2}),corn=analyseCornHeat(snapshot,{year:2025,from:selection.cornFrom,to:selection.cornTo});
 const make=(id,label,detail,search,attachment)=>({id,label,detail,search,href:attachment.labUrl,preview:attachment.chart,scope:attachment.scope,retainedAt:d.source.capturedAt,sourceHashes:attachment.sourceHashes});
 return [make('weather-runs','When did hot days persist?','Wichita · 2025 · '+events.events.length+' confirmed runs of 2+ days · retained '+d.source.capturedAt.slice(0,10),'heat freezing wet weather events consecutive duration NOAA station runs',climateEventGuideReport(events,d,selection)),
 make('corn-gdd','How much corn heat accumulated?','Wichita · Apr–Oct 2025 · '+corn.paired+'/'+corn.expected+' paired days · retained '+d.source.capturedAt.slice(0,10),'corn growing degree days GDD heat agriculture NOAA station crop',cornHeatGuideReport(corn,d,selection))];
}
const target=new URL('../app/labs/weather-study-previews.json',import.meta.url),output=JSON.stringify(buildWeatherStudyPreviews(),null,2)+'\n';
if(process.argv.includes('--check')){if(readFileSync(target,'utf8')!==output)throw Error('Weather tool figures are out of date.');}else writeFileSync(target,output);
console.log('Verified two weather study previews from the retained station snapshot.');
