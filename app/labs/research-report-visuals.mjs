// Self-contained print figures for the browser-local report format. SVG
// geometry is derived only from finite numbers; all source text is escaped.
// Keep the exact plotted values beside the figure, including missing values.
export const escapeReportHTML=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const esc=escapeReportHTML,finite=v=>typeof v==='number'&&Number.isFinite(v);
export const reportRowsTable=(labels,rows,caption='')=>`<div class="table"><table>${caption?`<caption>${esc(caption)}</caption>`:''}<thead><tr>${labels.map(c=>`<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td>${esc(v??'Not supplied')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

const coord=v=>Number.isFinite(v)?Number(v.toFixed(2)):0;
const clamp=v=>Math.max(0,Math.min(1,v));
// Normalization also handles very large finite values without overflow in the
// subtraction of opposite-signed extrema. A constant series sits in the middle.
function fraction(v,lo,hi){if(lo===hi)return .5;const scale=Math.max(Math.abs(lo),Math.abs(hi));const f=(v/scale-lo/scale)/(hi/scale-lo/scale);return Number.isFinite(f)?clamp(f):.5;}
const ticks=(lo,hi)=>lo===hi?[lo]:[0,.25,.5,.75,1].map(t=>lo*(1-t)+hi*t).filter(finite);
const barTicks=(lo,hi)=>lo<0&&hi>0?[lo,0,hi]:ticks(lo,hi);
const axisNumber=new Intl.NumberFormat('en-US',{maximumSignificantDigits:5});
const compactMagnitude=v=>Math.abs(v)>=1e6&&Math.abs(v)<1e12;
function tickLabel(v){if(v===0)return '0';const a=Math.abs(v);if(compactMagnitude(v)){const unit=a>=1e9?1e9:1e6;return axisNumber.format(v/unit)+(unit===1e9?'B':'M');}return a>=1e12||a<.001?v.toExponential(2):axisNumber.format(v);}
const svgText=(x,y,label,anchor='start',size=11)=>`<text x="${coord(x)}" y="${coord(y)}" text-anchor="${anchor}" font-size="${size}" fill="#46616f">${esc(label)}</text>`;
const line=(x1,x2,y1,y2,stroke='#d0e0e3')=>`<line x1="${coord(x1)}" x2="${coord(x2)}" y1="${coord(y1)}" y2="${coord(y2)}" stroke="${stroke}"/>`;
const markTitle=(p,chart)=>`<title>${esc(`${p.label}: ${p.value===null?'Not supplied':p.value}${chart.kind==='range'?' – '+p.high:''} ${chart.unit||''}`)}</title>`;
function svg(chart,w,h,marks){const n=chart.values.filter(p=>finite(p.value)).length;return `<svg class="report-chart" data-chart-kind="${esc(chart.kind)}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(`${chart.label} — ${chart.unit}; ${n} reported positions, ${chart.values.length-n} missing`)}"><title>${esc(chart.label+' — '+chart.unit)}</title>${marks}</svg>`;}

function rangeFigure(chart){
 const series=chart.values;if(!series.length)return '';
 const lo=Math.min(...series.map(p=>p.value)),hi=Math.max(...series.map(p=>p.high)),w=760,left=210,right=42,step=27,top=30,h=top+series.length*step+48,x=v=>left+(1-fraction(v,lo,hi))*(w-left-right);
 const axis=ticks(lo,hi).map(v=>line(x(v),x(v),top,h-44)+svgText(x(v),h-26,tickLabel(v),'middle')).join('');
 const marks=series.map((p,i)=>{const y=top+(i+.5)*step;return `<g>${markTitle(p,chart)}${svgText(left-10,y+4,p.label.slice(0,28),'end',12)}<line x1="${coord(x(p.high))}" x2="${coord(x(p.value))}" y1="${coord(y)}" y2="${coord(y)}" stroke="#16899a" stroke-width="6" stroke-linecap="round"/><circle cx="${coord(x(p.high))}" cy="${coord(y)}" r="3" fill="#a8792e"/><circle cx="${coord(x(p.value))}" cy="${coord(y)}" r="3" fill="#16899a"/></g>`;}).join('');
 return svg(chart,w,h,svgText(left,16,'OLDER / UPPER')+svgText(w-right,16,'YOUNGER / LOWER','end')+axis+marks+svgText(left+(w-left-right)/2,h-6,chart.unit,'middle'));
}

function horizontalBars(chart,valid){
 const series=chart.values,lo=Math.min(0,...valid),hi=Math.max(0,...valid),w=760,left=220,right=65,step=27,top=18,h=top+series.length*step+48,x=v=>left+fraction(v,lo,hi)*(w-left-right),base=x(0);
 const axis=barTicks(lo,hi).map(v=>line(x(v),x(v),top,h-46)+svgText(x(v),h-27,tickLabel(v),'middle')).join('')+line(base,base,top,h-46,'#8faeba');
 const marks=series.map((p,i)=>{const y=top+(i+.5)*step,label=svgText(left-10,y+4,p.label.slice(0,28),'end',12);if(!finite(p.value))return `<g>${label}${svgText(w-right,y+4,'Not supplied','end')}</g>`;
  const mark=p.value===0?`<circle data-mark="zero" cx="${coord(base)}" cy="${coord(y)}" r="3" fill="#16899a"/>`:`<rect data-mark="bar" x="${coord(Math.min(base,x(p.value)))}" y="${coord(y-7)}" width="${coord(Math.abs(x(p.value)-base))}" height="14" rx="2" fill="#16899a"/>`;
  return `<g>${markTitle(p,chart)}${label}${mark}</g>`;
 }).join('');
 return svg(chart,w,h,axis+marks+svgText(left+(w-left-right)/2,h-6,chart.unit,'middle'));
}

function stripeColor(t){const stops=t<.5?[[28,76,130],[224,232,227]]:[[224,232,227],[189,68,47]],f=t<.5?t*2:(t-.5)*2;return 'rgb('+stops[0].map((v,i)=>Math.round(v+(stops[1][i]-v)*f)).join(',')+')';}

function orderedFigure(chart,valid){
 const series=chart.values,w=760,h=250,left=72,right=28,top=24,bottom=46,inner=w-left-right,innerH=h-top-bottom;
 const lo=chart.kind==='bars'?Math.min(0,...valid):Math.min(...valid),hi=chart.kind==='bars'?Math.max(0,...valid):Math.max(...valid),x=i=>left+inner*(i+.5)/series.length,y=v=>top+innerH*(1-fraction(v,lo,hi));
 const positions=series.length<=5?series.map((_,i)=>i):[0,Math.floor((series.length-1)/2),series.length-1];
 const xLabels=[...new Set(positions)].map(i=>svgText(x(i),h-20,series[i].label.slice(0,20),'middle')).join('');
 if(chart.kind==='stripes'){
  const marks=series.map((p,i)=>finite(p.value)?`<rect data-mark="stripe" x="${coord(left+inner*i/series.length)}" y="${top}" width="${coord(inner/series.length+.1)}" height="${innerH}" fill="${stripeColor(fraction(p.value,lo,hi))}">${markTitle(p,chart)}</rect>`:'').join('');
  const legend=lo===hi?svgText(left,14,`Constant reported value · ${tickLabel(lo)} ${chart.unit}`):svgText(left,14,`Lower · ${tickLabel(lo)} ${chart.unit}`)+svgText(w-right,14,`Higher · ${tickLabel(hi)} ${chart.unit}`,'end');
  return svg(chart,w,h,legend+marks+xLabels);
 }
 const axis=(chart.kind==='bars'?barTicks(lo,hi):ticks(lo,hi)).map(v=>line(left,w-right,y(v),y(v))+svgText(left-9,y(v)+4,tickLabel(v),'end')).join('');let marks='';
 if(chart.kind==='line'){
  let path='',started=false;for(let i=0;i<series.length;i++){const v=series[i].value;if(!finite(v)){started=false;continue;}path+=`${started?'L':'M'}${coord(x(i))},${coord(y(v))} `;started=true;}
  marks=`<path data-mark="series" d="${path}" stroke="#16899a" stroke-width="3" fill="none" stroke-linejoin="round"/>`+series.map((p,i)=>finite(p.value)?`<circle data-mark="point" cx="${coord(x(i))}" cy="${coord(y(p.value))}" r="3" fill="#16899a">${markTitle(p,chart)}</circle>`:'').join('');
 }else{
  const base=y(0),width=Math.max(1,inner/series.length*.68);
  marks=line(left,w-right,base,base,'#8faeba')+series.map((p,i)=>{if(!finite(p.value))return '';return p.value===0?`<circle data-mark="zero" cx="${coord(x(i))}" cy="${coord(base)}" r="3" fill="#16899a">${markTitle(p,chart)}</circle>`:`<rect data-mark="bar" x="${coord(x(i)-width/2)}" y="${coord(Math.min(base,y(p.value)))}" width="${coord(width)}" height="${coord(Math.abs(base-y(p.value)))}" rx="2" fill="#16899a">${markTitle(p,chart)}</rect>`;}).join('');
 }
 return svg(chart,w,h,axis+marks+xLabels+svgText(left,14,chart.unit));
}

export function renderReportChart(chart){
 if(!chart)return '';
 const valid=chart.values.filter(p=>finite(p.value)).map(p=>p.value),missing=chart.values.length-valid.length;
 let graphic='',description='';
 if(chart.kind==='range'){graphic=rangeFigure(chart);description='Endpoints show the reported younger/lower and older/upper bounds; equal bounds remain a point.';}
 else if(valid.length){const categorical=chart.kind==='bars'&&chart.values.length<=24&&chart.values.some(p=>!/^\d{4}(?:$|-|s)/.test(p.label));graphic=categorical?horizontalBars(chart,valid):orderedFigure(chart,valid);description=chart.kind==='line'?'Points follow the supplied order. Missing positions break the line; they are not interpolated.':chart.kind==='stripes'?'Color encodes the reported value within this selected range. Constant values are neutral; blank positions are missing.':'Bars extend from zero; dots on the baseline are reported zeroes. Missing positions are not bars. Labels follow the supplied categories, not an inferred interval scale.';}
 const labels=chart.kind==='range'?['Source label','Younger / lower ('+chart.unit+')','Older / upper ('+chart.unit+')']:['Source label',chart.unit||'Value'];
 const rows=chart.values.map(p=>chart.kind==='range'?[p.label,p.value,p.high]:[p.label,p.value]);
 const compactUnits=chart.values.some(p=>finite(p.value)&&compactMagnitude(p.value)||chart.kind==='range'&&finite(p.high)&&compactMagnitude(p.high));
 return `<figure><h3>${esc(chart.label)} <small>${esc(chart.unit)}</small></h3>${graphic||'<p class="note">No quantified values in the selected view.</p>'}${graphic?`<p class="figure-note">${valid.length} reported · ${missing} missing. ${esc(description)}${compactUnits?' M = million; B = billion in axis labels. Exact native values follow.':''}</p>`:''}${chart.method?`<p class="figure-note">${esc(chart.method)}</p>`:''}${reportRowsTable(labels,rows,'Exact plotted values')}</figure>`;
}
