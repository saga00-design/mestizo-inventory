import {attachCodes,matchesCodeFilter} from './report-codes.js';
import {matchesReportQuery,sortReportRows} from './report-sort.js';
export const barLocations=['bar-1','bar-2','bodega-esquina'];
const known=x=>typeof x==='number'&&Number.isFinite(x);
const sum=values=>values.length&&values.every(known)?Math.round(values.reduce((a,b)=>a+b,0)*1e6)/1e6:undefined;
const targetSum=values=>values.some(known)?Math.round(values.reduce((a,b)=>a+(known(b)?b:0),0)*1e6)/1e6:undefined;
const diff=(a,b)=>known(a)&&known(b)?Math.round((a-b)*1e6)/1e6:undefined;
export function stockRows(report,products){
 const pars=new Map((report.pars||[]).map(p=>[p.id,p])),latest=new Map((report.replenishment||[]).map(p=>[p.id,p]));
 return attachCodes(report.rows,products).map(row=>{
  const par=pars.get(row.id),obs=latest.get(row.id),target=par&&par.unit===row.unit&&known(par.level)?par.level:undefined;
  // Replenishment uses the latest physical observation, monthly count remains the basis for ledger consumption.
  const actual=obs&&known(obs.quantity)?obs.quantity:row.current;
  const targetDifference=diff(actual,target);
  return {...row,target,actual,targetDifference,toBuy:known(targetDifference)?Math.max(0,-targetDifference):undefined,observationDate:obs?.date||row.countDate,observationSource:obs?.source|| (known(row.current)?'monthlyCount':''),editId:row.id};
 });
}
export function barTotals(rows){
 const groups=new Map();
 for(const row of rows){if(!barLocations.includes(row.sectionId))continue;const key=row.codeIdentity||row.id;const g=groups.get(key)||[];g.push(row);groups.set(key,g);}
 return [...groups.values()].map(g=>{
  const parts=barLocations.map(id=>g.find(p=>p.sectionId===id)),first=g[0],out={...first,section:'Bar total',sectionId:'__bar_total__',id:first.id,editId:first.id,department:first.department,countedBy:'',countedById:'',countDate:'',observationDate:'',observationSource:'',costPrice:undefined,supplier:'',supplierCode:first.supplierCode};
  for(const key of ['target','actual','toBuy','current','previous','purchased','returned','inbound','outbound','expectedStock','difference','consumption','wasted','broken','unclassified','stockValue','nextValue'])out[key]=sum(parts.map(p=>p?.[key]));
  out.target=targetSum(parts.map(p=>p?.target));out.targetIncomplete=parts.some(p=>!known(p?.target));
  out.targetDifference=out.targetIncomplete?undefined:diff(out.actual,out.target);out.countStatus=parts.every(p=>p?.missing)?'notPlanned':!known(out.current)?'notCounted':out.current===0?'zeroConfirmed':'countConfirmed';return out;
 });
}
export const legacyBar=r=>!barLocations.includes(r.sectionId)&&/^bar inventory$/i.test(String(r.section||'').trim());
export function reportLocations(rows){const planned=rows.filter(r=>!r.missing),source=planned.length?planned:rows,locations=new Map();for(const r of source)if(r.sectionId&&!legacyBar(r))locations.set(r.sectionId,{id:r.sectionId,name:r.section});const hasBar=source.some(r=>legacyBar(r)||barLocations.includes(r.sectionId));return [...locations.values(),...(hasBar?[{id:'__bar_total__',name:'Bar total'}]:[])];}
export function reportProgressRows(rows,location){if(location==='__bar_total__'){const old=rows.filter(r=>legacyBar(r)&&!r.missing);return old.length?old:rows.filter(r=>barLocations.includes(r.sectionId));}return location?rows.filter(r=>r.sectionId===location):rows;}
export function reportSelection(s){
 const all=stockRows(s.report,s.products),location=s.reportSection||'',department=s.reportDepartment||'';
 const totals=barTotals(all),historical=all.filter(r=>legacyBar(r)&&!r.missing).map(row=>{const total=totals.find(t=>t.codeIdentity===row.id);return total?{...row,target:total.target,targetIncomplete:total.targetIncomplete,targetDifference:total.targetIncomplete?undefined:diff(row.actual,total.target),toBuy:undefined}:row;});
 const scoped=location==='__bar_total__'?(historical.length?historical:totals):all.filter(r=>(!department||r.department===department)&&(!location||r.sectionId===location));
 const filtered=scoped.filter(r=>(!s.reportFilter||s.reportFilter==='all'||r.countStatus===s.reportFilter)&&matchesCodeFilter(r,s.reportCodeFilter)&&matchesReportQuery(r,s.reportQuery));
 return {scoped,rows:sortReportRows(filtered,s.reportSort)};
}
