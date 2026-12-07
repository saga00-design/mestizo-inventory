import {columns} from './report-columns.js';
const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
const statusRank={notCounted:0,zeroConfirmed:1,countConfirmed:2,notPlanned:3};
const blank=v=>v===undefined||v===null||v==='';
const codeKeys=new Set(['barcode','supplierCode']);
export function nextSort(current,key){
 if(!columns.some(c=>c[0]===key))return current;
 return {key,direction:current?.key===key&&current.direction==='asc'?'desc':'asc'};
}
export function sortReportRows(rows,sort,employeeName=r=>r.countedBy){
 const col=columns.find(c=>c[0]===sort?.key);
 if(!col)return rows.slice();
 const [key,prop]=col,dir=sort.direction==='desc'?-1:1;
 const get=r=>key==='photo'?Number(Boolean(r.currentPhoto)):key==='employee'?employeeName(r):key==='countState'?statusRank[r.countStatus]:r[prop];
 return rows.slice().sort((a,b)=>{
  const x=get(a),y=get(b);
  let order=0;
  if(blank(x)||blank(y)){
    if(blank(x)!==blank(y))return codeKeys.has(key)?(blank(x)?-1:1)*dir:blank(x)?1:-1;
  }else if(typeof x==='number'&&typeof y==='number')order=x-y;
  else order=collator.compare(String(x),String(y));
  return order*dir||collator.compare(a.name||'',b.name||'')||collator.compare(a.section||'',b.section||'')||collator.compare(a.id||'',b.id||'');
 });
}
export function matchesReportQuery(row,query){
 const words=String(query||'').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
 const hay=[row.name,row.currentBarcode,row.supplierCode].filter(Boolean).join(' ').toLocaleLowerCase();
 return words.every(word=>hay.includes(word));
}
