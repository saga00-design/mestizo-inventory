import {invoiceCodeHints,descriptionMatches} from './supplier-codes.js';
import {barcodeKey} from './barcode-search.js';
const clean=v=>String(v??'').trim();
const normal=v=>clean(v).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export const numeric=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
export function amount(v,max=1000000000){const n=Number(v);if(!clean(v)||!numeric(n)||n>max)throw Error('analysisInvalid');return Math.round(n*100)/100;}
export function grossProfit({opening,purchases,closing,sales,confirmed}){
 if(!confirmed||![opening,closing,sales].every(numeric)||!Number.isFinite(purchases)||sales<=0)return null;
 const cost=Math.round((opening+purchases-closing)*100)/100,profit=Math.round((sales-cost)*100)/100;
 return {cost,profit,margin:profit/sales*100,costPercent:cost/sales*100};
}
export function valuation(rows,prices){if(!rows.length||rows.some(r=>!numeric(r.quantity)||(r.quantity!==0&&!numeric(prices.get(r.id)))))return undefined;return Math.round(rows.reduce((a,r)=>a+r.quantity*(prices.get(r.id)||0),0)*100)/100;}
export function replenishment(products,pars,observations){
 return pars.flatMap(par=>{const item=products.find(p=>p.id===par.id&&!p.archived);if(!item||!numeric(par.level)||par.unit!==item.unit)return [];const obs=observations.get(item.id),quantity=obs?.quantity;
 return [{id:item.id,name:item.name,section:item.section,unit:item.unit,par:par.level,quantity,date:obs?.date,source:obs?.source,need:numeric(quantity)?Math.max(0,Math.round((par.level-quantity)*1000000)/1000000):undefined}];}).sort((a,b)=>(b.need??-1)-(a.need??-1)||a.name.localeCompare(b.name));
}
export function supplierPrices(current,earlier){
 const buckets=new Map();
 for(const [period,entries] of [[0,earlier],[1,current]])for(const e of entries){if(e.kind!=='purchase')continue;for(const l of e.lines||[]){if(!numeric(l.cost)||!numeric(l.quantity)||l.quantity===0||!l.unit)continue;const key=JSON.stringify([normal(e.supplier),l.masterId||l.productId,l.unit]),b=buckets.get(key)||[[],[]];b[period].push({supplier:e.supplier,name:l.name,unit:l.unit,price:l.cost,qty:l.quantity,date:e.date,invoice:e.invoiceNumber,id:e.id||''});buckets.set(key,b);}}
 const rows=[];for(const [older,newer] of buckets.values()){if(!newer.length)continue;const rank=(a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)||a.price-b.price;newer.sort(rank);older.sort(rank);const latest=newer.at(-1),previous=older.at(-1),qty=newer.reduce((s,l)=>s+l.qty,0),spend=newer.reduce((s,l)=>s+l.qty*l.price,0);rows.push({...latest,quantity:qty,spend,average:spend/qty,previous:previous?.price,previousDate:previous?.date,change:previous&&previous.price>0?(latest.price/previous.price-1)*100:undefined});}
 return rows.sort((a,b)=>Math.abs(b.change??0)-Math.abs(a.change??0)||a.name.localeCompare(b.name));
}
// Conservative line suggestions only: no inferred quantities or pack conversions.
export function invoiceHints(text,products,section='',supplier=''){
 const active=products.filter(p=>!p.archived&&p.section&&(!section||p.section===section)),hints=[];
 for(const raw of String(text||'').split(/\r?\n/).slice(0,500)){const line=raw.trim(),n=normal(line);if(n.length<4)continue;const byCode=invoiceCodeHints(line,products,supplier,section);if(byCode){hints.push({line:line.slice(0,300),...byCode,product:byCode.ids.length===1?byCode.ids[0]:''});continue;}const tokens=line.split(/\s+/).map(x=>x.replace(/^[,;:]+|[,;:.]+$/g,''));const bar=active.filter(p=>p.barcode&&tokens.some(x=>barcodeKey(x)===barcodeKey(p.barcode)));const desc=bar.length?[]:descriptionMatches(line,products,supplier,section);if(bar.length||desc.length){const ids=bar.length?bar.map(p=>p.id):desc;hints.push({line:line.slice(0,300),ids,product:ids.length===1?ids[0]:'',method:bar.length?'barcode':'description'});continue;}const candidates=active.filter(p=>{const name=normal(p.name);return name.length>=4&&(' '+n+' ').includes(' '+name+' ');});const max=Math.max(0,...candidates.map(p=>normal(p.name).length));const matches=candidates.filter(p=>normal(p.name).length===max);if(matches.length)hints.push({line:line.slice(0,300),ids:matches.map(p=>p.id),product:matches.length===1?matches[0].id:''});}
 return hints.slice(0,50);
}
