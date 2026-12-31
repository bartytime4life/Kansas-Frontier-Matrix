// Applied investigation reports. These adapters use the existing guide models
// and verified source descriptors, not the overview figures shown on cards.
// Only scalar settings, bounded summaries and source receipts enter reports.
import {guidedViewAttachment,readPreview} from './research-reports.mjs';
import {PUBLIC_LAB_SNAPSHOTS} from './public-snapshots.mjs';
import {storyById} from '../living-welcome/stories/registry.mjs';
import {validStoryBundle} from '../living-welcome/stories/story-bundle.mjs';
import {recordModel,filterRecords,metricOf,describe} from '../living-welcome/stories/record-model.mjs';
import {createFlowReport} from './river-flow/flow-report.mjs';
import {createSeasonReceipt} from './tornado-season/season-receipt.mjs';
import {PERIODS as SEASON_PERIODS,summarizeSeason} from './tornado-season/season-model.mjs';
import {PERIODS as QUAKE_PERIODS,compareCatalog,catalogWindow,catalogSettings} from './earthquakes/catalog-model.mjs';
import {climateReceipt,cornHeatReceipt} from './heat-and-rain/climate-model.mjs';
import {climateEventReceipt} from './heat-and-rain/climate-events.mjs';
import {droughtReceipt} from './county-drought/drought-model.mjs';
import {soilReceipt,soilPairReceipt} from './soil-profile/soil-model.mjs';
import {airReceipt} from './daily-air-quality/air-model.mjs';
import {sunlightReceipt} from './sunlight-and-sky/sunlight-model.mjs';
import {officesInView} from './ghost-towns/post-office-model.mjs';
import {rangeLabel,resultText,waterComparison,waterRecordSelection,unitLabel} from './water-chemistry/water-model.mjs';
import {compareIssues} from './newspaper-pulse/cohort.mjs';
const ORIGIN='https://kansasfrontiermatrix.com';
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const quantified=v=>finite(v)?v:null;
const safe=v=>v===undefined?null:v;
const chart=(label,unit,values,method,kind='bars')=>({kind,label,unit,values,method});
const point=(label,value)=>({label:String(label),value:quantified(value)});
const table=(columns,rows)=>({columns,rows:rows.map(r=>r.map(safe))});
const periodText=(from,to)=>from+' – '+to;
const monthName=i=>String(i).padStart(2,'0');
const byKeys=(obj,keys)=>Object.fromEntries(keys.filter(k=>obj?.[k]!==undefined).map(k=>[k,obj[k]]));
function localUrl(path){
 if(typeof path!=='string'||!/^\/(?:science-data|labs-data|data|labs)\/[a-zA-Z0-9_./-]+$/.test(path)||path.split('/').includes('..'))throw new Error('Unknown retained view path.');
 return ORIGIN+path;
}
function displayBinding(descriptor,label='Verified display snapshot'){
 return {label,url:localUrl(descriptor.url||descriptor.path),sha256:descriptor.sha256,retrievedAt:null};
}
function rawBinding(source,label='Captured provider source',clock=null){
 return {label,url:source.url,sha256:source.sha256||source.rawSha256,retrievedAt:source.capturedAt||source.retrievedAt||clock};
}
function retainedBinding(storyId,label='Bundled display projection'){
 const p=readPreview(storyId),href=storyById(storyId)?.href;if(!p?.sourceHashes?.[0]||!href)throw new Error('Bundled guide source missing.');return {label,url:ORIGIN+href,sha256:p.sourceHashes[0],retrievedAt:null};
}
function bindingsForBundle(bundle,storyId,verifiedSha){
 const manifest=PUBLIC_LAB_SNAPSHOTS[storyId],source=bundle?.data?.sourceSnapshot;
 if(!manifest||verifiedSha!==manifest.sha256||!validStoryBundle(bundle,storyId)||!source||source.retrievedAt!==manifest.retrievedAt)throw new Error('The applied public snapshot has not been verified.');
 return [displayBinding(manifest),rawBinding(source,'Captured original source')];
}
function finalize(story,details){
 const dates=details.sourceBindings.map(b=>b.retrievedAt).filter(v=>typeof v==='string'&&Number.isFinite(Date.parse(v))).sort((a,b)=>Date.parse(b)-Date.parse(a));
 return guidedViewAttachment(story,{...details,retrievedAt:dates[0]??null});
}

export function riverGuideReport(bundle,settings,verifiedSha){
 const bindings=bindingsForBundle(bundle,'river-memory',verifiedSha),{receipt:r}=createFlowReport(bundle,settings),s=r.selection,c=r.coverage;
 return finalize('river-flow',{settings:byKeys(s,['period','first','second','frequency','threshold','scale']),sourceBindings:bindings,coverage:periodText(s.from,s.to),
  scope:`Two selected gauges · ${c.matchedDays} matched dates of ${c.calendarDays} calendar days (${c.excludedDays} excluded). Applied discharge threshold ${s.threshold} ft³/s; requested exceedance frequency ${s.frequency}%.`,
  chart:chart(`Matched days at or above ${s.threshold} ft³/s`,'days',r.results.map(v=>point(v.name,v.threshold.atOrAboveDays)),r.method.threshold+' '+r.method.missing),
  table:table(['Gauge','Matched days','Flow at requested frequency (ft³/s)','Days reaching frequency flow','Days reaching threshold','Threshold share (%)'],r.results.map(v=>[v.name,c.matchedDays,v.frequency.dischargeCfs,v.frequency.reachedDays,v.threshold.atOrAboveDays,v.threshold.atOrAboveShare===null?null:100*v.threshold.atOrAboveShare])),
  note:r.limits.join(' ')+' Daily qualifiers and full paired series remain in the lab downloads.'});
}

export function tornadoGuideReport(bundle,settings,verifiedSha){
 const bindings=bindingsForBundle(bundle,'tornado-tracks',verifiedSha),r=createSeasonReceipt(bundle,settings,ORIGIN),period=SEASON_PERIODS.find(p=>p.id===settings.period),summary=summarizeSeason(bundle.data.records,period);
 const months=(settings.month?[summary.months[settings.month-1]]:summary.months).map(m=>{const rows=m.rows.filter(v=>!settings.year||v.year===settings.year);return {name:m.name,tracks:rows.length,days:new Set(rows.map(v=>v.date)).size};});
 const selectedScope=(settings.year?String(settings.year):period.label)+(settings.month?' · '+months[0].name:' · All months');
 return finalize('tornado-season',{settings:byKeys(settings,['period','month','year','layer','count']),sourceBindings:bindings,coverage:selectedScope,scope:`${selectedScope}: ${r.results.tracks} reported tracks and ${r.results.days} distinct dates with a reported track. Only the selected archive records are counted.`,
  chart:chart(settings.count==='days'?'Days with a tornado in the applied selection':'Reported tracks in the applied selection',settings.count==='days'?'days':'tracks',months.map(m=>point(m.name,settings.count==='days'?m.days:m.tracks)),r.method.trackCount+' '+r.method.dayCount),
  table:table(['Month','Reported tracks','Distinct tornado dates'],months.map(m=>[m.name,m.tracks,m.days])),note:'Counts describe reports and detection/recording practice, not true tornado incidence, individual risk or a forecast. Historical reporting and rating conventions differ. Source locations, track geometry and impact identifiers stay in the lab.'});
}

export function earthquakeGuideReport(bundle,settings,verifiedSha){
 const bindings=bindingsForBundle(bundle,'shaking-ground',verifiedSha),s=catalogSettings({...settings,mag:String(settings.mag),event:''}),periods=[QUAKE_PERIODS.find(p=>p.id===s.first),QUAKE_PERIODS.find(p=>p.id===s.second)],results=compareCatalog(bundle.data.records,periods,s.mag,catalogWindow(bundle.data.sourceSnapshot.url));
 if(results.some(v=>!v))throw new Error('Both selected catalog windows must be covered.');
 return finalize('earthquake-catalog',{settings:byKeys(s,['first','second','mag','layer']),sourceBindings:bindings,coverage:periods.map(p=>p.label).join(' vs '),scope:`Two covered catalog periods · recorded events with magnitude ≥ ${s.mag}. All qualifying events in each period, regardless of the visual map layer.`,
  chart:chart(`Mean recorded events per year, M ≥ ${s.mag}`,'records/year',results.map(r=>point(r.period.label,r.perYear)),'Divide the selected catalog record count by the number of complete calendar years in each covered period.'),
  table:table(['Period','Records','Mean records/year','Depths supplied','Median depth (km)'],results.map(r=>[r.period.label,r.selected.length,r.perYear,r.depthCount,r.medianDepth])),
  note:'Counts and magnitude thresholds describe a regional catalog; differences in detection, review, coverage and magnitude type affect comparability. No earthquake forecast, causal inference, or event coordinates are included.'});
}

export function climateGuideReport(analysis,descriptor,selection){
 if(selection.station!==analysis.station.id||selection.year!==analysis.year||selection.month!==analysis.month||selection.heat!==analysis.heatC||selection.wet!==analysis.wetMm||!['heat','rain','frost'].includes(selection.view))throw new Error('Apply the current weather selection before capturing it.');
 const r=climateReceipt(analysis,descriptor,selection.units),{year,month}=analysis,mode=selection.view,imperial=selection.units==='imperial',isRain=mode==='rain',key=mode==='frost'?'tmin':isRain?'prcp':'tmax',convert=v=>v===null?null:isRain?imperial?v/25.4:v:imperial?v*9/5+32:v;
 const unit=isRain?imperial?'in':'mm':imperial?'°F':'°C',days=analysis.days,monthly=month?analysis.monthly.filter(m=>m.month===month):analysis.monthly,thresholdCount=m=>m.valid[key]?isRain?m.wetDays:mode==='frost'?m.frostDays:m.hotDays:null;
 const dailyLabel=isRain?'Qualified daily liquid-equivalent precipitation':mode==='frost'?'Qualified daily minimum temperature':'Qualified daily maximum temperature';
 const metricLabel=isRain?`Days precipitation ≥ ${analysis.wetMm} mm`:mode==='frost'?'Days minimum ≤ 0°C':`Days maximum ≥ ${analysis.heatC}°C`;
 const method=r.method;
 const figure=month?chart(dailyLabel,unit,days.map(d=>point(d.date,convert(d[key].value))),method,'line'):chart(metricLabel,'days',monthly.map(m=>point(year+'-'+monthName(m.month),thresholdCount(m))),method);
 const settings=byKeys(selection,['station','year','month','units','heat','wet','date','view','cornFrom','cornTo','event','eventDays']);
 return finalize('heat-and-rain',{settings,sourceBindings:[displayBinding(r.snapshot),rawBinding(r.source,'Captured NOAA station file')],coverage:periodText(days[0].date,days.at(-1).date),
  scope:`${analysis.station.name} · ${month?year+'-'+monthName(month):year} · ${mode} view. ${analysis.valid[key]} qualified ${key.toUpperCase()} readings of ${analysis.expected} daily positions. Thresholds and display units are retained; event-run and corn-GDD substudies are separate.`,
  chart:figure,table:table(['Month','Calendar days','Qualified days','Excluded days',metricLabel],monthly.map(m=>[year+'-'+monthName(m.month),m.expected,m.valid[key],m.excluded[key],thresholdCount(m)])),note:r.limitations.join(' ')+' The figure reports the main applied weather view; separate event-run or corn-degree-day downloads are not substituted.'});
}

export const WEATHER_REPORT_RUN_LIMIT=20;
const weatherUnits=units=>{if(!['metric','imperial'].includes(units))throw Error('Choose metric or imperial report units.');return units==='imperial';};
const runBoundary=value=>value==='selection-edge'?'Selection edge; continuation unknown':value==='unavailable-day'?'Unavailable day; continuation unknown':'Qualified nonmatching day';
export function climateEventReportFigure(analysis,units='metric'){
 weatherUnits(units);
 const known=analysis.support.validDays>0,rows=analysis.events.slice(0,WEATHER_REPORT_RUN_LIMIT);
 const method='Confirmed consecutive observation days, longest first; equal lengths start earliest. At most 20 longest runs across the applied selection, independent of the six-row on-screen table page. Missing readings stop confirmation; no gaps filled. Selection edges and unavailable neighbors leave continuation unknown.';
 return rows.length?chart('Longest confirmed '+analysis.selection.kind+' runs','confirmed days',rows.map(r=>point(r.from+' – '+r.to,r.days)),method):chart('Runs meeting the selected minimum duration','runs',[point('Qualifying runs',known?0:null)],method+' Zero means eligible readings but no qualifying run; no eligible readings means unavailable.');
}
export function climateEventGuideReport(analysis,descriptor,selection){
 const r=climateEventReceipt(analysis,descriptor),s=r.selection,imperial=weatherUnits(selection.units);
 if(selection.station!==r.station.id||selection.year!==s.year||selection.month!==s.month||selection.heat!==s.heatC||selection.wet!==s.wetMm||(selection.event??'heat')!==s.kind||(selection.eventDays??2)!==s.minimumDays)throw Error('Apply the current weather-run selection before capturing it.');
 const rows=r.events.slice(0,WEATHER_REPORT_RUN_LIMIT),known=r.support.validDays>0,wet=s.kind==='wet',unit=wet?imperial?'in':'mm':imperial?'°F':'°C';
 const convert=v=>v===null?null:Number((wet?imperial?v/25.4:v:imperial?v*9/5+32:v).toFixed(8));
 const rule=s.kind==='heat'?`daily maximum ≥ ${s.heatC} °C`:s.kind==='frost'?'daily minimum ≤ 0 °C':`quantified daily precipitation ≥ ${s.wetMm} mm`;
 const settings={...byKeys(selection,['station','year','month','units','heat','wet','date','view']),event:s.kind,eventDays:s.minimumDays,reportStudy:'events',method:r.method.id,runCount:known?r.events.length:null,includedRuns:rows.length,expectedDays:r.support.expectedDays,validDays:r.support.validDays,unavailableDays:r.support.unavailableDays,matchingDays:r.support.matchingDays};
 return finalize('heat-and-rain',{title:'Weather runs · '+r.station.name,settings,provider:'NOAA NCEI GHCN-Daily',sourceUrl:r.source.url,sourceBindings:[displayBinding(r.snapshot),rawBinding(r.source,'Captured NOAA station file')],coverage:periodText(r.period.from,r.period.to),
  scope:`${r.station.name} · ${rule}, minimum ${s.minimumDays} confirmed days. ${r.support.validDays}/${r.support.expectedDays} eligible observation days; ${r.support.unavailableDays} unavailable; ${r.support.matchingDays} threshold matches before applying minimum duration. ${known?`${r.events.length} qualifying runs; report includes the ${rows.length} longest (limit ${WEATHER_REPORT_RUN_LIMIT}).`:'No eligible readings: qualifying-run count unavailable, not an observed zero.'} The report selects across all runs, not the current table page. Display units ${selection.units}; boundary reasons remain separate from durations.`,
  chart:climateEventReportFigure(analysis,selection.units),table:table(['Rank','From','Through','Confirmed days',wet?'Quantified precipitation ('+unit+')':(s.kind==='frost'?'Coldest minimum':'Hottest maximum')+' ('+unit+')','Before run','After run'],rows.map((e,i)=>[i+1,e.from,e.to,e.days,convert(wet?e.totalMm:e.peakC),runBoundary(e.startBoundary),runBoundary(e.endBoundary)])),
  note:r.limitations.join(' ')+' Full run list, raw daily readings and source flags remain in the lab downloads.'});
}
export function cornHeatReportFigure(analysis,units='metric'){
 const imperial=weatherUnits(units),convert=v=>v===null?null:Math.round(v*(imperial?180:100))/100;
 return chart('Monthly corn growing degree days',imperial?'°F·days':'°C·days',analysis.monthly.map(m=>point(m.month,convert(m.degreeDaysC))),'Clamp both qualified daily temperatures to 10–30 °C, average and subtract the 10 °C base. A day needs both temperatures; no missing day is estimated. Monthly values with incomplete paired coverage are observed subtotals. Fahrenheit degree days = Celsius degree days × 9/5, without a 32-degree offset.');
}
export function cornHeatGuideReport(analysis,descriptor,selection){
 const r=cornHeatReceipt(analysis,descriptor,selection.units),s=r.selection,imperial=weatherUnits(selection.units),unit=imperial?'°F·days':'°C·days';
 const from=selection.cornFrom??`${selection.year}-04-01`,to=selection.cornTo??`${selection.year}-10-31`;
 if(selection.station!==r.station.id||selection.year!==s.year||from!==s.from||to!==s.to)throw Error('Apply the current corn heat window before capturing it.');
 const settings={station:selection.station,year:s.year,units:selection.units,cornFrom:s.from,cornTo:s.to,reportStudy:'corn',method:r.method.id,expectedDays:r.support.expectedDays,pairedDays:r.support.pairedDays,excludedDays:r.support.excludedDays,degreeDays:imperial?r.metrics.degreeDaysF:r.metrics.degreeDaysC,totalStatus:r.metrics.status};
 return finalize('heat-and-rain',{title:'Corn GDD · '+r.station.name,settings,provider:'NOAA NCEI GHCN-Daily',sourceUrl:r.source.url,sourceBindings:[displayBinding(r.snapshot),rawBinding(r.source,'Captured NOAA station file')],coverage:periodText(s.from,s.to),
  scope:`${r.station.name} · applied corn heat window ${s.from} through ${s.to}, independent of the main weather month. ${r.support.pairedDays}/${r.support.expectedDays} days have both qualified temperatures; ${r.support.excludedDays} missing or withheld. ${r.metrics.status==='unavailable'?'Growing degree days unavailable':`${imperial?r.metrics.degreeDaysF:r.metrics.degreeDaysC} ${unit} · ${r.metrics.status==='window-total'?'complete window total':'observed subtotal; not an estimated complete total'}`}. Both temperatures are limited to 50–86 °F (10–30 °C); base 50 °F (10 °C).`,
  chart:cornHeatReportFigure(analysis,selection.units),table:table(['Month','GDD ('+unit+')','Paired days','Expected days','Excluded days','Coverage'],r.monthly.map(m=>[m.month,imperial?m.degreeDaysF:m.degreeDaysC,m.paired,m.expected,m.expected-m.paired,m.paired===0?'Unavailable':m.paired===m.expected?'Complete':'Observed subtotal'])),note:r.limitations.join(' ')+' Method: '+r.method.documentation+' '+r.method.conversion+' Full daily temperatures and qualification flags remain in the unchanged corn CSV.'});
}

export function countyDroughtGuideReport(analysis,descriptor,selection){
 const r=droughtReceipt(analysis,descriptor),s=analysis.settings,level=s.level===4?'D4':`D${s.level}+`,count=v=>v.valid?v.thresholdWeeks:null;
 const sources=analysis.sources.filter(v=>v.year>=s.fromYear&&v.year<=s.toYear);
 return finalize('county-drought',{settings:{...byKeys(s,['countyId','compareId','fromYear','toYear','level','threshold']),...byKeys(selection,['date','wheatA','wheatB'])},sourceBindings:[displayBinding(r.displaySnapshot),...sources.map(v=>rawBinding(v,'USDM annual source '+v.year))],coverage:periodText(analysis.period.from,analysis.period.to),
  scope:`${analysis.primary.name} and ${analysis.comparison.name} · ${level}, at least ${s.threshold}% of county area, selected assessment years ${s.fromYear}–${s.toYear}. Weekly assessment counts, not days of physical drought.`,
  chart:chart(`Reported assessments meeting ${level} area threshold`,'assessments',[analysis.primary,analysis.comparison].map(v=>point(v.name,count(v))),'Count observed weekly source assessments with cumulative severity area ≥ selected threshold. Missing assessments are excluded; no area or duration is inferred.'),
  table:table(['County','Expected','Reported','Missing','Meets threshold','Peak share (%)','Longest observed run'],[analysis.primary,analysis.comparison].map(v=>[v.name,v.expected,v.valid,v.missing,count(v),v.peakShare,v.valid?v.longestRun.count:null])),
  note:'USDM describes county-area assessments, not farm or point measurements. Cumulative severity categories overlap. Missing assessments break runs; boundary runs are censored. The optional wheat cohort is a separate investigation.'});
}

export function soilGuideReport(analysis,descriptor,citation,selection){
 const r=soilReceipt(analysis,descriptor,citation),s=analysis.settings,unit=s.variable==='moisture'?'m³/m³':'°C',source=analysis.sources.find(v=>v.year===s.year);
 return finalize('soil-profile',{settings:{station:analysis.station.id,...s,...byKeys(selection,['date','compare'])},sourceBindings:[displayBinding(r.displaySnapshot),rawBinding(source,'NOAA station file · '+s.year)],coverage:periodText(analysis.period.from,analysis.period.to),scope:`${analysis.station.name} · ${periodText(analysis.period.from,analysis.period.to)} · ${s.variable}; inspected depth ${s.depth} cm. ${analysis.valid} of ${analysis.expected} quantified daily readings at selected depth. ${selection.compare?'This report captures the primary station; the optional paired comparison is separately loaded.':''}`,
  chart:chart(`Median daily ${s.variable} by measured depth`,unit,analysis.depths.map(d=>point(d.depthCm+' cm',d.median)),r.method),
  table:table(['Depth (cm)','Reported','Missing','Minimum ('+unit+')','Median ('+unit+')','Maximum ('+unit+')'],analysis.depths.map(d=>[d.depthCm,d.valid,d.missing,d.min,d.median,d.max])),
  note:'Independent depth series at one point; no interpolation, filled readings, field-scale inference or depth average. The optional second-station comparison and raw daily observations remain in the guide.'});
}

export function soilPairGuideReport(primarySnapshot,descriptor,otherSnapshot,otherDescriptor,citation,selection){
 const r=soilPairReceipt(primarySnapshot,descriptor,otherSnapshot,otherDescriptor,selection,citation),s=r.settings,direction=r.primary.name+' minus '+r.other.name;
 const settings={station:r.primary.id,...s,date:r.inspectedDate,compare:true,reportStudy:'pairs',primarySnapshot:r.primary.snapshot.sha256,otherSnapshot:r.other.snapshot.sha256,pairedDays:r.pairedDays,expectedDays:r.expectedDays,primaryMedian:r.primaryMedian,otherMedian:r.otherMedian,medianDailyDifference:r.medianDifference};
 const bindings=[displayBinding(r.primary.snapshot,'Primary soil display snapshot'),rawBinding(r.primary.original,'Primary NOAA station file · '+s.year),displayBinding(r.other.snapshot,'Comparison soil display snapshot'),rawBinding(r.other.original,'Comparison NOAA station file · '+s.year)];
 return finalize('soil-profile',{title:'Soil Profile · paired stations',settings,sourceBindings:bindings,coverage:periodText(r.period.from,r.period.to),
  scope:`${direction} · ${periodText(r.period.from,r.period.to)} · ${s.variable} at ${s.depth} cm · local-standard day UTC−6. ${r.pairedDays}/${r.expectedDays} dates paired; ${r.expectedDays-r.pairedDays} without a pair. Medians on paired dates: primary ${r.primaryMedian??'unavailable'}, comparison ${r.otherMedian??'unavailable'} ${r.unit}; median daily difference ${r.medianDifference??'unavailable'} ${r.unit}.`,
  chart:chart((s.month?'Daily difference · ':'Median daily difference by month · ')+direction,r.unit,s.month?r.days.map(d=>point(d.date,d.difference)):r.months.map(m=>point(s.year+'-'+monthName(m.month),m.medianDifference)),r.method,s.month?'line':'bars'),
  table:table(['Month','Expected dates','Paired dates','Without a pair','Median daily difference ('+r.unit+')'],r.months.map(m=>[s.year+'-'+monthName(m.month),m.expectedDays,m.pairedDays,m.expectedDays-m.pairedDays,m.medianDifference])),
  note:r.method+' '+r.limitations+' Review and source admission PENDING; release UNRELEASED. Full daily paired and unpaired readings remain in the separate JSON download.',
  description:'Both verified station sources and the exact selected window, depth, variable and inspected date are retained. The link reopens this paired study and checks both display fingerprints before a new report capture.'});
}

export function airGuideReport(analysis,descriptor,inspectedDate){
 const r=airReceipt(analysis,descriptor,{inspectedDate}),s=analysis.settings,figure=s.month?chart('Reported daily county AQI','AQI',analysis.days.map(d=>point(d.date,d.aqi)),r.methods.aqi+' '+r.methods.countySupport,'line'):chart(`Reported days AQI ≥ ${s.threshold}`,'days',analysis.months.map(m=>point(s.year+'-'+monthName(m.month),m.reported?m.thresholdDays:null)),r.methods.threshold+' '+r.methods.percentage);
 return finalize('daily-air-quality',{settings:{county:s.countyId,year:s.year,month:s.month,threshold:s.threshold,date:inspectedDate},sourceBindings:[displayBinding(r.display),...r.sources.map(v=>rawBinding(v,'EPA annual AQI file '+v.year))],coverage:periodText(analysis.period.from,analysis.period.to),
  scope:`${analysis.county.name} · ${periodText(analysis.period.from,analysis.period.to)} · AQI ≥ ${s.threshold}; ${analysis.reported}/${analysis.expected} dates reported. County reported monitor AQI, not personal exposure.`,
  chart:figure,table:table(['Month','Expected','Reported','Missing','Days meeting threshold','% of reported','Median AQI','Maximum AQI'],analysis.months.map(m=>[m.label,m.expected,m.reported,m.missing,m.reported?m.thresholdDays:null,m.thresholdPct,m.medianAqi,m.maxAqi])),
  note:'County daily index from reporting monitors, not a county-average concentration or personal exposure estimate. Missing dates are not clean-air days. Reporting coverage and pollutant mix differ.'});
}

export function sunlightGuideReport(analysis,selection){
 if(selection.primary!==analysis.point.id||selection.comparison!==analysis.comparisonPoint.id||selection.year!==analysis.year||selection.month!==analysis.month)throw new Error('Apply the current sunlight comparison before capturing it.');
 const r=sunlightReceipt(analysis),days=analysis.days,months=analysis.month?analysis.monthly.filter(m=>m.month===analysis.month):analysis.monthly,desc=analysis.descriptors;
 const bindings=[displayBinding(desc.primary,'Primary modeled display snapshot'),rawBinding(desc.primary.source,'Primary NASA POWER source')];
 if(desc.comparison.id!==desc.primary.id)bindings.push(displayBinding(desc.comparison,'Comparison modeled display snapshot'),rawBinding(desc.comparison.source,'Comparison NASA POWER source'));
 const unit='kWh/m²/day',value=day=>day.primary.allSky.value===null||day.comparison.allSky.value===null?null:day.primary.allSky.value-day.comparison.allSky.value;
 return finalize('sunlight-and-sky',{settings:byKeys(selection,['primary','comparison','year','month','date']),sourceBindings:bindings,coverage:periodText(days[0].date,days.at(-1).date),
  scope:`${analysis.point.name||analysis.point.id} versus ${analysis.comparisonPoint.name||analysis.comparisonPoint.id} · ${periodText(days[0].date,days.at(-1).date)}, NASA Local Solar Time. ${analysis.summary.paired.days} matched modeled all-sky days.`,
  chart:analysis.month?chart('Primary minus comparison · paired daily all-sky energy',unit,days.map(d=>point(d.date,value(d))),r.method,'line'):chart('Primary minus comparison · mean paired daily energy',unit,months.map(m=>point(analysis.year+'-'+monthName(m.month),m.paired.meanDifference)),r.method),
  table:table(['Month','Matched days','Primary mean','Comparison mean','Mean difference'],months.map(m=>[monthName(m.month),m.paired.days,m.paired.primaryMean,m.paired.comparisonMean,m.paired.meanDifference])),
  note:r.limitations.join(' ')});
}

export function terrainGuideReport(dataset,controls){
 if(dataset?.bundle?.format!=='kfm-neon-science-records-v1'||dataset.receipt?.review?.status!=='pending'||dataset.receipt?.preview?.source?.site!=='KONZ')throw new Error('Load the validated NEON provider pilot first.');
 const model=recordModel(dataset.bundle),metric=metricOf(model,controls),allowed=['dtm_m','dsm_m','chm_m','surface_above_ground_m'];
 if(!metric||!allowed.includes(metric.key))throw new Error('Choose a supported terrain measurement.');
 const records=filterRecords(model,{controls,time:null}),stats=describe(records,metric.key),source=dataset.receipt.preview.source;
 const settings={metric:metric.key,...byKeys(controls,['view','minValue','maxValue','xMetric','yMetric'])};
 if(typeof controls.query==='string'&&controls.query)settings.textFilterApplied=true;
 const bindings=source.files.map(f=>({label:'NEON '+f.kind.toUpperCase()+' provider file · '+f.product+' (catalog reference)',url:dataset.bundle.sources[0].url,sha256:f.sha256,retrievedAt:null}));
 return finalize('neon-terrain',{settings,sourceBindings:bindings,provider:'National Ecological Observatory Network (NEON)',sourceUrl:dataset.bundle.sources[0].url,coverage:'Konza Prairie · '+source.month+' catalog month',scope:`${stats.total} selected display-sample rows of ${model.records.length}; ${stats.count} quantified ${metric.label} readings and ${stats.missing} missing. Catalog month ${source.month}. Provider preview review pending; sample spacing is not native coverage.`,
  chart:chart(metric.label+' · selected sample summaries','m',[point('Minimum',stats.min),point('Median',stats.median),point('Mean',stats.mean),point('Maximum',stats.max)],'Summary of finite selected grid samples; zero is valid. Spatial neighbors are not independent. The bounds are descriptive, not a confidence interval.'),
  table:table(['Selected rows','Reported','Missing','Minimum (m)','Median (m)','Mean (m)','Maximum (m)'],[[stats.total,stats.count,stats.missing,stats.min,stats.median,stats.mean,stats.max]]),
  note:'Provider-pilot context only; scientific accuracy, source admission and release remain pending. No exact sample coordinates, site-level abundance, biomass, carbon, species or change estimate. The regional USGS card context is not used for this analysis.',
  description:'The selected metric and descriptive source-grid summaries are captured. Exact sample selection/coordinates and paired plots remain in the NEON lab; the link opens the provider pilot, not a replay of the sample grid.'});
}

export function postalGuideReport(snapshot,year,view){
 if(!['all','events'].includes(view)||!Number.isInteger(year))throw new Error('Choose a recorded post-office view.');
 const visible=officesInView(snapshot.records,year,view),counts=['established','discontinued'].map(key=>visible.filter(r=>view==='events'?r[key]===year:Number.isInteger(r[key])).length);
 return finalize('boom-and-ghost-towns',{settings:{year,view},sourceBindings:[retainedBinding('boom-and-ghost-towns'),rawBinding(snapshot.source,'Blevins & Helbock captured source')],coverage:view==='all'?'All retained Douglas County records':String(year),scope:`Douglas County · ${visible.length} of ${snapshot.records.length} records in the ${view==='all'?'all-records':year+' event-year'} view. Counts of recorded opening and closing fields can include the same office in both groups.`,
  chart:chart(view==='all'?'Records with dated opening or closure':`Recorded post office events · ${year}`,'records',[point('Established',counts[0]),point('Discontinued',counts[1])],view==='events'?'Count source records where the respective recorded date equals the selected event year.':'Count records with a supplied integer year for each event field, not unique establishments.'),
  table:table(['Visible records','Recorded openings','Recorded closures','Missing opening year','Missing closure year'],[[visible.length,...counts,visible.filter(r=>!Number.isInteger(r.established)).length,visible.filter(r=>!Number.isInteger(r.discontinued)).length]]),
  note:'A recorded postal office opening or closing is not settlement foundation, abandonment, population, or proof of continuous operation. Undated and noncontinuous records retain their limitations. No office identifiers or coordinates in this summary.'});
}

export function replayGuideReport(snapshot,weekDate){
 const week=snapshot.weeks.find(w=>w.validFrom===weekDate);if(!week)throw new Error('Choose an assessment date in the replay.');
 const days=Array.from({length:7},(_,i)=>new Date(Date.parse(week.validFrom+'T00:00:00Z')+i*86400000).toISOString().slice(0,10)),byDate=new Map(snapshot.dailyFlow.map(r=>[r.date,r.value]));
 return finalize('drought-replay-2012',{settings:{week:week.validFrom},sourceBindings:[retainedBinding('drought-replay-2012'),rawBinding(snapshot.sources.drought,'Captured USDM weekly area statistics',snapshot.retrievedAt),rawBinding(snapshot.sources.flow,'Captured USGS daily mean discharge',snapshot.retrievedAt)],coverage:periodText(week.validFrom,week.validThrough),scope:`Finney County assessment valid ${periodText(week.validFrom,week.validThrough)} · ${days.filter(d=>finite(byDate.get(d))).length}/7 reported Garden City gauge daily means. County-area percentages and gauge flow retained separately.`,
  chart:chart('Daily mean discharge in the selected assessment validity interval',snapshot.station.unit,days.map(d=>point(d,byDate.get(d))),'USGS daily mean values for the seven dates in the validity interval; a missing day is not filled, and reported zero is valid.','line'),
  table:table(['Severity','County area (%)'],week.shares.map((v,i)=>[i===4?'D4':`D${i}+`,v])),
  note:'USDM percentages describe county area, not streamflow or physical drought duration. Some gauge dates follow the assessment. The two sources describe different supports and do not establish causation.'});
}

export function waterGuideReport(snapshot,period,detection,interval){
 if(!['all',...snapshot.periods.map(p=>p.id)].includes(period)||!['all',...new Set(snapshot.records.map(r=>r.status))].includes(detection))throw new Error('Choose a valid sample filter.');
 const {bins}=waterComparison(snapshot),active=interval===null?null:bins[interval];
 if(interval!==null&&!active)throw new Error('Choose a valid concentration range.');
 const rows=waterRecordSelection(snapshot,{period,detection,interval:active}),summaries=snapshot.periods.filter(p=>period==='all'||p.id===period).map(p=>{const subset=rows.filter(v=>v.period===p.id),values=subset.filter(v=>v.status==='numeric').map(v=>Number(resultText(v))).filter(finite).sort((a,b)=>a-b),n=values.length;return {label:p.label,count:subset.length,n,nonDetects:subset.length-n,median:n?(values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2:null};});
 const settings={period,detection,interval:active?rangeLabel(active):'All ranges'};
 return finalize('water-chemistry',{settings,sourceBindings:[retainedBinding('water-chemistry'),rawBinding(snapshot.sources.results,'Captured dissolved nitrate results')],coverage:'2019–2022 · selected sample periods',scope:`Little Arkansas River near Sedgwick · ${rows.length} selected source results; period ${period}, detection ${detection}, concentration range ${settings.interval}. Medians are conditional on the current filter.`,
  chart:chart('Median quantified nitrate in selected sample rows',unitLabel,summaries.map(v=>point(v.label,v.median)),'Median of quantified samples in each selected window. Non-detects remain unquantified, with no zero or limit substitution.'),
  table:table(['Window','Selected results','Quantified','Non-detects','Median ('+unitLabel+')'],summaries.map(v=>[v.label,v.count,v.n,v.nonDetects,v.median])),
  note:'These are selected surface-water sample results, not a continuous time series, drinking-water compliance assessment or causal trend. The displayed filter can change the comparison; missing/non-detect results are not assigned a concentration.',
  description:'The current period, detection and concentration-range filters were applied to the source rows. These filters are documented in the report; reopen the guide to reapply them.'});
}

export function newspaperGuideReport(cohort,result,issueDate,matchesOnly){
 const comparison=compareIssues(cohort,...result.terms);if(!comparison)throw new Error('Choose two valid OCR words.');
 const selected=comparison.issues.find(v=>v.date===issueDate);
 if(!selected)throw new Error('Choose an edition in the fixed cohort.');
 return finalize('newspaper-pulse',{settings:{termA:comparison.terms[0],termB:comparison.terms[1],edition:issueDate,matchesOnly:Boolean(matchesOnly)},sourceBindings:[{...retainedBinding('newspaper-pulse','Bundled OCR comparison index (source capture date)'),retrievedAt:cohort.retrievedAt}],provider:cohort.source.provider,sourceUrl:cohort.source.url,coverage:comparison.issues.map(v=>v.date).join(' & '),scope:`Two fixed Abilene Weekly Reflector editions · words "${comparison.terms.join('" and "')}". Page hits, not word frequency; inspected edition ${issueDate}.`,
  chart:chart('Digitized pages containing each OCR word','pages',comparison.issues.flatMap(v=>comparison.terms.map((word,i)=>point(v.date+' · '+word,v.totals[i]))),'Case-insensitive whole-word OCR match; count each page at most once per word. Words can overlap; edition denominators remain separate.'),
  table:table(['Edition','Word','Digitized pages','Pages with word','Share (%)'],comparison.issues.flatMap(v=>comparison.terms.map((word,i)=>[v.date,word,v.pages.length,v.totals[i],v.shares[i]===null?null:100*v.shares[i]]))),
  note:'Uncorrected optical-character recognition can miss or misread words. These are two selected editions, not estimates of language frequency, social prevalence or a historical trend.',
  description:'Current comparison words, inspected edition and page-filter setting are recorded. The guide can be reopened and the documented words reapplied.'});
}

export function imageryGuideReport(pair,mode,split,showMarker){
 if(!['swipe','side-by-side'].includes(mode)||!Number.isFinite(split)||split<0||split>100||pair.editions.length!==2)throw new Error('Open an intact imagery comparison.');
 const bindings=[retainedBinding('kansas-then-and-now'),...pair.editions.flatMap(e=>[{label:e.year+' exact local WebP',url:localUrl(e.preview),sha256:e.previewSha256,retrievedAt:null},{label:e.year+' captured image export SHA (provider catalog reference)',url:e.catalog,sha256:e.sourceSha256,retrievedAt:pair.retrievedAt}])];
 return finalize('kansas-then-and-now',{settings:{mode,splitPercent:split,showMarker:Boolean(showMarker)},sourceBindings:bindings,coverage:pair.editions.map(e=>e.year+' edition').join(' & '),scope:'Paired historical aerial image editions of the Garden City area. The selected comparison presentation is retained as context; this is a visual review, not a measurement of change.',
  table:table(['Image edition','Source acquisition window'],pair.editions.map(e=>[String(e.year),e.window])),
  note:'Edition dates are not verified individual flight dates. Color, shadow, alignment and processing differ. No quantitative change, structural assessment or exact location coordinates are inferred from the comparison.',
  description:'The compared image editions, presentation mode and divider setting are documented. The report links to the exact retained image previews and opens the imagery guide.'});
}

export function historicPhotoGuideReport(stop){
 if(!stop||!['barracks','quarters','commissary'].includes(stop.id))throw new Error('Choose one survey photograph.');
 return finalize('historic-places',{settings:{stop:stop.id},sourceBindings:[{label:'Exact retained HABS survey photograph',url:localUrl('/labs/fort-larned/'+stop.id+'.jpg'),sha256:stop.sha256,retrievedAt:null}],provider:'Library of Congress · Historic American Buildings Survey',sourceUrl:stop.photo,coverage:'July 1965 survey photograph',scope:`Fort Larned · ${stop.title}. Photo caption: ${stop.caption}`,
  table:table(['Building','Survey identification','Photographer','Photograph date'],[[stop.title,stop.survey,'David von Riesen','July 1965']]),
  note:'A historical archival photograph records a particular view and date, not complete or present-day conditions. Consult the original Library of Congress record and NPS history for interpretation.',
  description:'The selected archival photograph and its exact retained file fingerprint are attached. The lab link opens the corresponding historical photograph.'});
}
