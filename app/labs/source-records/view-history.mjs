import { archiveStudy, studySelections, studySelectionKey, defaultStudySelection, LITERATURE_INDEXES, sourceStudyHref } from '../source-studies.mjs';

// Only an opaque entry token is stored in browser history. The bounded journal
// itself lives in this document's memory, with no local/sessionStorage writes,
// user-entered filters or archive import identities in shareable URLs.
export const SOURCE_VIEW_HISTORY_KEY='kfmSourceViewEntry';
const sameLocation=(a,b)=>a.study===b.study&&a.selection===b.selection&&a.index===b.index;
export function sourceLocation(search){
  const p=new URLSearchParams(search),ids=p.getAll('study'),study=ids.length===1&&archiveStudy(ids[0])?ids[0]:null;
  const key=studySelectionKey(study),choices=studySelections(study),selected=key?p.getAll(key):[],indexes=p.getAll('index');
  return {study,selection:selected.length===1&&choices&&Object.hasOwn(choices,selected[0])?selected[0]:defaultStudySelection(study),index:study==='research-literature'&&indexes.length===1&&Object.hasOwn(LITERATURE_INDEXES,indexes[0])?indexes[0]:'auto'};
}
export const initialSourceView=location=>({location,cursors:[null],filter:'',chartId:null,contextChartId:null});
export const sourceLocationHref=location=>sourceStudyHref(location.study,location.selection,location.index);
export function advanceSourceView(view,next){
  if(!archiveStudy(view?.location?.study)?.collection||typeof next!=='string'||!next.length||next.length>1200||view.cursors.includes(next))return null;
  return {...view,cursors:[...view.cursors,next]};
}
export function previousSourceView(view,first=false){
  return view?.cursors.length>1?{...view,cursors:first?[null]:view.cursors.slice(0,-1)}:null;
}
export function sourceHistoryState(existing,token){return {...(existing&&typeof existing==='object'?existing:{}),[SOURCE_VIEW_HISTORY_KEY]:token};}
export function createSourceViewJournal(){
  const entries=new Map(),copy=view=>({...view,location:{...view.location},cursors:[...view.cursors]});
  return {
    remember(token,view){
      entries.delete(token);
      // A long, manually explored archive still works; do not retain an
      // unbounded cursor chain solely for browser history restoration.
      if(!token||view.cursors.length>256)return;
      entries.set(token,copy(view));while(entries.size>16)entries.delete(entries.keys().next().value);
    },
    restore(token,location){
      const view=entries.get(token);if(!view||!sameLocation(view.location,location))return null;
      entries.delete(token);entries.set(token,view);return copy(view);
    },
  };
}
