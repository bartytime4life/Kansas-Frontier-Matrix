import previews from './record-previews.json' with {type:'json'};

export const getRecordPreview=id=>Object.hasOwn(previews,id)?previews[id]:null;
const integerFormatter=new Intl.NumberFormat('en-US');
export const formatRecordValue=v=>v===null||v===undefined||v===''?'—':typeof v==='number'&&Number.isInteger(v)?integerFormatter.format(v):String(v);
const tickValue=v=>Math.abs(v)>=1e12||v!==0&&Math.abs(v)<1e-4?v.toExponential(3):formatRecordValue(Number(v.toPrecision(5)));
const numeric=v=>typeof v==='number'&&Number.isFinite(v);
const accent='var(--record-accent,#79d3c4)';
const geologicColor={Carboniferous:'#91bca5',Permian:'#e6b477',Cretaceous:'#80ced5',Quaternary:'#c3a9df'};
const pointTitle=(p,chart)=>`${p.label}: ${formatRecordValue(p.value)}${chart.kind==='range'?' – '+formatRecordValue(p.high):''} ${chart.unit||''}`;
const axisLabel=s=>String(s??'').slice(0,28);
const stripe=t=>{const stops=t<.5?[[28,76,130],[224,232,227]]:[[224,232,227],[189,68,47]],f=t<.5?t*2:(t-.5)*2;return 'rgb('+stops[0].map((v,i)=>Math.round(v+(stops[1][i]-v)*f)).join(',')+')';};

function RangeMarks({chart,compact,wide}){
 const series=chart.values.filter(p=>numeric(p.value)&&numeric(p.high)&&p.high>=p.value);
 if(!series.length)return <div className="kfm-figure-empty">No comparable reported bounds</div>;
 const w=compact?(wide?360:152):680,step=compact?(wide?Math.min(21,83/series.length):66/series.length):27,top=compact?5:30,bottom=compact?(wide?20:5):42,h=top+step*series.length+bottom;
 const left=compact?(wide?146:8):196,right=compact?(wide?24:8):44,innerW=w-left-right,lo=Math.min(...series.map(p=>p.value)),hi=Math.max(...series.map(p=>p.high)),scale=Math.max(1,Math.abs(lo),Math.abs(hi)),upper=hi/scale,span=upper-lo/scale||1;
 // Older ages at left, younger at right. An equal-bound source value is a dot,
 // not an arbitrarily widened age range. Never imply observations in gaps.
 const position=v=>hi===lo ? .5 : (upper-v/scale)/span,x=v=>left+position(v)*innerW,ticks=hi===lo?[hi]:Array.from({length:5},(_,i)=>hi*(1-i/4)+lo*(i/4)),label=chart.label+'. '+series.length+' reported lower/upper bounds. Older ages at left, younger ages at right.';
 const marks=<svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="kfm-figure-marks kfm-range-marks" focusable="false"><title>{label}</title>
 {ticks.map((v,i)=><g key={i}><line x1={x(v)} x2={x(v)} y1={top} y2={h-bottom} stroke="currentColor" strokeOpacity=".14"/>{(!compact||wide&&(i===0||i===ticks.length-1))&&<text x={x(v)} y={h-bottom+(compact?13:18)} textAnchor="middle" fontSize={compact?13.4:14} fill="currentColor">{tickValue(v)}</text>}</g>)}
 {!compact&&<><text x={left} y="16" fontSize="14" fill="currentColor">OLDER</text><text x={w-right} y="16" textAnchor="end" fontSize="14" fill="currentColor">YOUNGER</text></>}
 {series.map((p,i)=>{const y=top+step*(i+.5),r=compact?Math.min(2.3,step*.27):3;const color=Object.hasOwn(geologicColor,p.label)?geologicColor[p.label]:accent;return <g key={i}><title>{pointTitle(p,chart)}</title>{(!compact||wide)&&<text x={left-8} y={y+3} textAnchor="end" fontSize={compact?13.4:14} fill="currentColor">{compact?axisLabel(p.label).slice(0,21):axisLabel(p.label)}</text>}<line x1={x(p.high)} x2={x(p.value)} y1={y} y2={y} stroke={color} strokeOpacity=".92" strokeWidth={compact?Math.max(1.4,Math.min(wide?6:4,step*.48)):6} strokeLinecap="round"/><circle cx={x(p.high)} cy={y} r={r} fill="#ead49c"/><circle cx={x(p.value)} cy={y} r={r} fill={color}/></g>;})}
 {!compact&&<text x={left+innerW/2} y={h-5} textAnchor="middle" fontSize="14" fill="currentColor">{chart.unit}</text>}
 </svg>;
 if(compact)return marks;
 return <div className="kfm-horizontal-chart">{marks}<div className="kfm-mobile-bars kfm-mobile-ranges" aria-label={label}><div className="kfm-mobile-bar-scale" aria-hidden="true"><span>Older · {tickValue(hi)}</span><span>Younger · {tickValue(lo)}</span></div><ul>{series.map((p,i)=>{const from=position(p.high),to=position(p.value),color=Object.hasOwn(geologicColor,p.label)?geologicColor[p.label]:accent;return <li key={i}><div className="kfm-mobile-bar-label"><span>{p.label}</span><strong>{formatRecordValue(p.high)} – {formatRecordValue(p.value)}</strong></div><div className="kfm-mobile-bar-track" aria-hidden="true"><i style={{left:`${from*100}%`,width:`${(to-from)*100}%`,background:color}}/><i className="kfm-mobile-bar-zero" style={{left:`${from*100}%`,background:'#ead49c'}}/><i className="kfm-mobile-bar-zero" style={{left:`${to*100}%`,background:color}}/></div></li>;})}</ul></div></div>;
}
function HorizontalBars({chart}){
 const series=chart.values,w=680,left=208,right=66,top=12,step=27,h=top+series.length*step+32,valid=series.filter(p=>numeric(p.value)),lo=Math.min(0,...valid.map(p=>p.value)),hi=Math.max(0,...valid.map(p=>p.value)),scale=Math.max(1,Math.abs(lo),Math.abs(hi)),low=lo/scale,span=hi/scale-low||1,inner=w-left-right,position=v=>(v/scale-low)/span,x=v=>left+position(v)*inner,base=x(0),zero=position(0);
 const ticks=lo===hi?[lo]:[lo,lo/2+hi/2,hi],label=`${chart.label}. ${valid.length} reported values; exact data table follows.`;
 return <div className="kfm-horizontal-chart"><svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="kfm-figure-marks" focusable="false"><title>{chart.label}</title>
 {ticks.map((v,i)=><g key={i}><line x1={x(v)} x2={x(v)} y1={top} y2={h-30} stroke="currentColor" strokeOpacity=".14"/><text x={x(v)} y={h-12} fontSize="14" textAnchor="middle" fill="currentColor">{tickValue(v)}</text></g>)}
 {series.map((p,i)=>{const y=top+step*(i+.5);return <g key={i}><title>{pointTitle(p,chart)}</title><text x={left-10} y={y+4} textAnchor="end" fontSize="14" fill="currentColor">{axisLabel(p.label)}</text>{numeric(p.value)?<><rect x={Math.min(x(p.value),base)} y={y-6} width={Math.abs(x(p.value)-base)} height="12" rx="2" fill={accent}/>{p.value===0&&<circle cx={base} cy={y} r="2" fill={accent}/>}<text x={p.value>=0?x(p.value)+6:x(p.value)-6} y={y+4} textAnchor={p.value>=0?'start':'end'} fontSize="14" fill="currentColor">{tickValue(p.value)}</text></>:<text x={base+5} y={y+4} fill="currentColor" fontSize="14">Not quantified</text>}</g>;})}
 </svg><div className="kfm-mobile-bars" aria-label={label}><div className="kfm-mobile-bar-scale" aria-hidden="true"><span>{tickValue(lo)}</span><span>{chart.unit}</span><span>{tickValue(hi)}</span></div><ul>{series.map((p,i)=>{
  const quantified=numeric(p.value),end=quantified?position(p.value):zero;
  return <li key={i}><div className="kfm-mobile-bar-label"><span>{p.label}</span><strong>{quantified?formatRecordValue(p.value):'Not quantified'}</strong></div><div className="kfm-mobile-bar-track" aria-hidden="true"><b style={{left:`${zero*100}%`}}/>{quantified&&(p.value===0?<i className="kfm-mobile-bar-zero" style={{left:`${zero*100}%`}}/>:<i style={{left:`${Math.min(end,zero)*100}%`,width:`${Math.abs(end-zero)*100}%`}}/>)}</div></li>;
 })}</ul></div></div>;
}
export function FigureMarks({chart,compact=false,wide=false}){
 const series=chart.values||[],valid=series.filter(p=>numeric(p.value));
 if(!valid.length)return <div className="kfm-figure-empty">No reported values in this selection</div>;
 if(chart.kind==='range')return <RangeMarks chart={chart} compact={compact} wide={wide}/>;
 if(chart.kind==='bars'&&!compact&&series.length<=24&&series.some(p=>!/^\d{4}(?:$|-|s)/.test(p.label)))return <HorizontalBars chart={chart}/>;
 const w=compact?(wide?360:152):680,h=compact?(wide?110:76):252,left=compact?(wide?28:7):68,right=compact?(wide?26:7):26,top=compact?(wide?14:7):21,bottom=compact?(wide?23:7):42,innerW=w-left-right,innerH=h-top-bottom;
 const min=chart.kind==='bars'?Math.min(0,...valid.map(p=>p.value)):Math.min(...valid.map(p=>p.value));
 const max=chart.kind==='bars'?Math.max(0,...valid.map(p=>p.value)):Math.max(...valid.map(p=>p.value));
 const extent=max-min||1,y=v=>top+innerH*(1-(max===min ? .5 :(v-min)/extent)),x=i=>left+innerW*(i+.5)/series.length;
 const zero=y(Math.max(min,Math.min(max,0))),barWidth=Math.max(1,innerW/series.length*.7);
 const label=`${chart.label}${chart.unit?` (${chart.unit})`:''}. ${valid.length} reported values; ${series.length-valid.length} missing. ${series[0]?.label??''} to ${series.at(-1)?.label??''}.`;
 let path='',started=false;for(let i=0;i<series.length;i++){const v=series[i].value;if(!numeric(v)){started=false;continue;}path+=`${started?'L':'M'}${x(i)},${y(v)} `;started=true;}
 const ticks=max===min?[min]:compact?[min,(max+min)/2,max]:Array.from({length:5},(_,i)=>min+(max-min)*i/4);
 const xLabels=[...new Set(series.length<=5?series.map((_,i)=>i):[0,Math.floor((series.length-1)/2),series.length-1])];
 return <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="kfm-figure-marks" focusable="false"><title>{label}</title>
  {chart.kind==='stripes'?series.map((p,i)=>{const t=numeric(p.value)?max===min ? .5 :(p.value-min)/extent:null;return <rect key={i} x={left+innerW*i/series.length} y={top} width={innerW/series.length+.1} height={innerH} fill={t===null?'transparent':stripe(t)}><title>{pointTitle(p,chart)}</title></rect>;}):<>
   {ticks.map((v,i)=><g key={i}><line x1={left} x2={w-right} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity=".15"/>{!compact&&<text x={left-8} y={y(v)+4} textAnchor="end" fontSize="14" fill="currentColor">{tickValue(v)}</text>}</g>)}
   {chart.kind==='line'?<><path d={path} fill="none" stroke={accent} strokeWidth={compact?2:2.8} vectorEffect="non-scaling-stroke" strokeLinejoin="round"/>{series.map((p,i)=>numeric(p.value)&&<circle key={i} cx={x(i)} cy={y(p.value)} r={compact?1.6:3} fill={accent}><title>{pointTitle(p,chart)}</title></circle>)}</>:<>
    <line x1={left} x2={w-right} y1={zero} y2={zero} stroke="currentColor" strokeOpacity=".4"/>{series.map((p,i)=>numeric(p.value)&&<g key={i}><title>{pointTitle(p,chart)}</title>{p.value===0?<circle cx={x(i)} cy={zero} r={compact?1.5:2.5} fill={accent}/>:<rect x={x(i)-barWidth/2} y={Math.min(zero,y(p.value))} width={barWidth} height={Math.abs(y(p.value)-zero)} rx={compact?1:2} fill={accent}/>}</g>)}
   </>}
  </>}
  {(!compact||wide)&&<>{(chart.kind==='stripes'||compact?[...new Set([0,series.length-1])]:xLabels).map(i=><text key={i} x={x(i)} y={h-(compact?5:19)} textAnchor="middle" fontSize={compact?16:14} fill="currentColor">{axisLabel(series[i]?.label).slice(0,18)}</text>)}{chart.kind==='stripes'&&<><text x={left} y={compact?11:15} fontSize={compact?16:14} fill="currentColor">Cooler · {tickValue(min)}{compact?'':` ${chart.unit}`}</text><text x={w-right} y={compact?11:15} textAnchor="end" fontSize={compact?16:14} fill="currentColor">Warmer · {tickValue(max)}{compact?'':` ${chart.unit}`}</text></>}</>}
 </svg>;
}
export function RecordThumbnail({preview,wide=false}){
 if(!preview)return <div className="kfm-source-plate"><strong>No verified figure</strong><small>Open the source for status.</small></div>;
 if(preview.kind==='photo')return <div className={`kfm-photo-plate${preview.image2?' kfm-photo-pair':''}`}>
  {/* These already encoded, fingerprinted archival previews are served unchanged; no runtime image service. */}
  {/* eslint-disable-next-line @next/next/no-img-element */}
  <img src={preview.image} decoding="async" loading="lazy" alt={preview.image2?'2021 aerial edition':preview.label}/>
  {/* eslint-disable-next-line @next/next/no-img-element -- The same retained-source preview contract applies to the comparison edition. */}
  {preview.image2&&<img src={preview.image2} decoding="async" loading="lazy" alt="2024 aerial edition"/>}
  <span>{preview.label}</span>
 </div>;
 return <figure className="kfm-record-plate" title={`${preview.scope} ${preview.note}`}><FigureMarks chart={preview} compact wide={wide}/><figcaption>{preview.contextOnly?'Regional context · ':''}{preview.label}{preview.unit?` · ${preview.unit}`:''}</figcaption></figure>;
}
export function ReportFigure({chart}){
 if(!chart)return null;
 if(chart.kind==='photo')return <figure className="kfm-full-figure"><RecordThumbnail preview={chart}/><figcaption>{chart.scope}</figcaption></figure>;
 return <figure className="kfm-full-figure"><figcaption><strong>{chart.label}</strong><span>{chart.unit||'Value'}</span></figcaption><div className="kfm-figure-scroll" role="group" tabIndex={0} aria-label={`${chart.label}, chart`}><FigureMarks chart={chart}/></div>{chart.method&&<p className="kfm-figure-method">{chart.method}</p>}<details><summary>Exact plotted values</summary><div className="kfm-research-table"><table><thead><tr><th scope="col">Source label</th>{chart.kind==='range'?<><th scope="col">Younger / lower ({chart.unit})</th><th scope="col">Older / upper ({chart.unit})</th></>:<th scope="col">{chart.unit||'Value'}</th>}</tr></thead><tbody>{chart.values.map((p,i)=><tr key={i}><th scope="row">{p.label}</th><td>{formatRecordValue(p.value)}</td>{chart.kind==='range'&&<td>{formatRecordValue(p.high)}</td>}</tr>)}</tbody></table></div></details></figure>;
}
