// Only named controls the corresponding guide already parses may enter a
// replay link. Do not copy a browser URL, map state, event IDs or geometry.
import {storyById} from '../living-welcome/stories/registry.mjs';
const same=keys=>Object.fromEntries(keys.split(' ').map(key=>[key,key]));
const QUERY=Object.freeze({
 'river-flow':same('period first second frequency threshold scale'),
 'tornado-season':same('period month year layer count'),
 'earthquake-catalog':same('first second mag layer'),
 'heat-and-rain':same('station year month units heat wet date view cornFrom cornTo event eventDays'),
 'county-drought':{countyId:'county',compareId:'compare',fromYear:'from',toYear:'to',...same('level threshold date wheatA wheatB')},
 'soil-profile':same('station year month depth variable date compare reportStudy primarySnapshot otherSnapshot'),
 'daily-air-quality':same('county year month threshold date'),
 'sunlight-and-sky':same('primary comparison year month date'),
 'boom-and-ghost-towns':same('year view'),
 'drought-replay-2012':same('week'),
});
export function guidedReportRoute(storyId,settings={}){
 const story=storyById(storyId);
 if(!story?.href)return null;
 if(storyId==='historic-places'&&['barracks','quarters','commissary'].includes(settings.stop))return story.href+'#'+settings.stop;
 if(!Object.hasOwn(QUERY,storyId))return story.href;
 const p=new URLSearchParams();
 for(const [key,param] of Object.entries(QUERY[storyId])){
  const value=settings[key];
  if(key==='compare'&&storyId==='soil-profile'){if(value===true)p.set(param,'1');continue;}
  if(typeof value==='number'&&Number.isFinite(value)||typeof value==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(value))p.set(param,String(value));
 }
 if(storyId==='heat-and-rain'&&['events','corn'].includes(settings.reportStudy))p.set('reportStudy',settings.reportStudy);
 return story.href+(p.size?'?'+p:'');
}
