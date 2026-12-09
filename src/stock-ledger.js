import {lookupSupplierCode,invoiceConversion} from './supplier-codes.js';
export const validMonth=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m);
export function priorMonth(m){const [y,n]=m.split('-').map(Number);return n===1?(y-1)+'-12':y+'-'+String(n-1).padStart(2,'0');}
export function countStatus(r){return r.missing?'notPlanned':typeof r.current!=='number'?'notCounted':r.current===0?'zeroConfirmed':'countConfirmed';}
export function progressOf(rows){
 const p={total:0,counted:0,zero:0,missing:0,notPlanned:0,sections:[]},groups=new Map();
 for(const r of rows){const status=countStatus(r);if(status==='notPlanned'){p.notPlanned++;continue;}const g=groups.get(r.section)||{name:r.section,total:0,counted:0,zero:0,missing:0};p.total++;g.total++;if(status==='notCounted'){p.missing++;g.missing++;}else{p.counted++;g.counted++;if(status==='zeroConfirmed'){p.zero++;g.zero++;}}groups.set(r.section,g);}
 p.sections=[...groups.values()];p.percent=p.total?Math.round(1000*p.counted/p.total)/10:0;return p;
}
const clean=x=>String(x??'').trim(),normal=x=>clean(x).normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
const number=(x,zero=false)=>{const n=Number(x);if(!clean(x)||!Number.isFinite(n)||n<0||(!zero&&n===0)||n>1000000)throw Error('ledgerInvalid');return n;};
export const invoiceKey=(supplier,ref)=>'invoice-'+encodeURIComponent(JSON.stringify([normal(supplier),normal(ref)]));
export function ledgerEntry(v,products){
 const date=clean(v.date),month=date.slice(0,7),kind=v.kind,note=clean(v.note),d=new Date(date+'T00:00:00Z');
 if(!validMonth(month)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date||note.length>1000||!['purchase','return','transfer','waste','breakage','spot'].includes(kind))throw Error('ledgerInvalid');
 const item=id=>{const p=products.find(p=>p.id===id&&!p.archived&&p.section);if(!p)throw Error('ledgerInvalid');return p;};
 const line=(p,q,zero=false)=>({productId:p.id,masterId:p.masterId||'',section:p.section,name:p.name,unit:p.unit,quantity:number(q,zero)});
 if(kind==='purchase'||kind==='return'){
 const supplier=clean(v.supplier),invoiceNumber=clean(v.invoiceNumber),id=invoiceKey(supplier,invoiceNumber);
 if(!supplier||!invoiceNumber||supplier.length>120||invoiceNumber.length>120||id.length>1400)throw Error('ledgerInvalid');
 const indices=Object.keys(v).filter(k=>/^product_\d+$/.test(k)).map(k=>k.slice(8));if(!indices.length||indices.length>50)throw Error('ledgerInvalid');
 const lines=indices.map(i=>{const p=item(v['product_'+i]),code=clean(v['supplier_code_'+i]),mode=v['pack_mode_'+i]||'unit';let pack=1;if(!['unit','pack'].includes(mode))throw Error('supplierCodeInvalid');if(code){const matches=lookupSupplierCode(products,supplier,code,p.section);if(matches.length!==1||matches[0].product.id!==p.id)throw Error('supplierCodeInvalid');if(mode==='pack')pack=matches[0].mapping.packSize;}else if(mode==='pack')throw Error('supplierCodeInvalid');const converted=invoiceConversion(number(v['qty_'+i]),number(v['cost_'+i],true),pack);return {...line(p,converted.quantity),...converted,...(code?{supplierCode:code}:{})};});
 return {id,fields:{kind,date,month,supplier,invoiceNumber,note,lines,net:Math.round(lines.reduce((s,l)=>s+l.lineNet,0)*100)/100}};
 }
 if(kind==='spot'&&Array.isArray(v.spotLines)){
  if(!v.spotLines.length||v.spotLines.length>50||new Set(v.spotLines.map(l=>l.id)).size!==v.spotLines.length)throw Error('ledgerInvalid');
  return {fields:{kind,date,month,supplier:'',invoiceNumber:'',note,lines:v.spotLines.map(l=>line(item(l.id),l.quantity,true)),net:0}};
 }
 const a=item(v.source),lines=[line(a,v.quantity,kind==='spot')];
 if(kind==='transfer'){const b=item(v.destination);if(!a.masterId||a.masterId!==b.masterId||a.section===b.section)throw Error('transferInvalid');lines.push(line(b,v.quantity));}
 else if(kind!=='spot'&&!note)throw Error('ledgerInvalid');
 return {fields:{kind,date,month,supplier:'',invoiceNumber:'',note,lines,net:0}};
}
export function reconcile(rows,entries,verified){
 const map=new Map(),get=id=>{if(!map.has(id))map.set(id,{purchased:0,returned:0,inbound:0,outbound:0,wasted:0,broken:0});return map.get(id);};
 let purchases=0,returns=0;
 for(const e of entries){if(e.kind==='spot')continue;if(e.kind==='purchase')purchases+=e.net;if(e.kind==='return')returns+=e.net;
 e.lines.forEach((l,i)=>{const a=get(l.productId),q=l.quantity;if(e.kind==='purchase')a.purchased+=q;if(e.kind==='return')a.returned+=q;if(e.kind==='transfer')a[i?'inbound':'outbound']+=q;if(e.kind==='waste')a.wasted+=q;if(e.kind==='breakage')a.broken+=q;});}
 const planned=new Set(rows.filter(r=>!r.missing).map(r=>r.id)),unmatched=[...map.keys()].filter(id=>!planned.has(id)).length;
 return {purchases,returns,netPurchases:purchases-returns,unmatched,rows:rows.map(r=>{const a=get(r.id),used=verified&&!r.missing&&typeof r.previous==='number'&&typeof r.current==='number'?r.previous+a.purchased-a.returned+a.inbound-a.outbound-r.current:undefined;return {...r,...a,countStatus:countStatus(r),consumption:used,expectedStock:verified&&!r.missing&&typeof r.previous==='number'?r.previous+a.purchased-a.returned+a.inbound-a.outbound-a.wasted-a.broken:undefined,unclassified:used===undefined?undefined:used-a.wasted-a.broken};})};
}
