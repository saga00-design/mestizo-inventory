import { stockIdentity } from './duplicate-stock.js';
export const drinkSections=[{id:'bar-1',name:'Bar 1',department:'beverage'},{id:'bar-2',name:'Bar 2',department:'beverage'},{id:'bodega-esquina',name:'Bodega Esquina',department:'beverage'}];
export function stockNumber(value,max=1000000){
 const raw=String(value??'').trim(); if(!raw)return undefined;
 const n=Number(raw);if(!Number.isFinite(n)||n<0||n>max)throw new Error('importInvalid');return n;
}
export function valueOf(quantity,cost){
 return typeof quantity==='number'&&Number.isFinite(quantity)&&typeof cost==='number'&&Number.isFinite(cost)?quantity*cost:undefined;
}
export function fbFields(entry,old={}){
 const supplier=String(entry.supplier??old.supplier??'').trim(),notes=String(entry.notes??old.notes??'').trim();
 const costPrice=entry.cost_price===undefined?old.costPrice:stockNumber(entry.cost_price);
 const sourceTotalCost=entry.source_total_cost===undefined?old.sourceTotalCost:stockNumber(entry.source_total_cost,1000000000);
 if(supplier.length>120||notes.length>1000)throw new Error('importInvalid');
 return {supplier,notes,...(costPrice===undefined?{}:{costPrice}),...(sourceTotalCost===undefined?{}:{sourceTotalCost})};
}
export function locationTabs(sections,products){
 const rank=s=>{const i=drinkSections.findIndex(d=>d.name.toLowerCase()===s.name.toLowerCase());return i<0?99:i;};
 return [...sections].sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name)).filter(s=>rank(s)<99||products.some(p=>p.section===s.id));
}

export function stockTotals(products){
 const active=products.filter(p=>!p.archived);
 const unique=new Set(active.map(p=>p.section&&p.name?stockIdentity(p.section,p.barcode,p.name):JSON.stringify(['unassigned',p.id]))).size;
 return {records:active.length,unique,duplicates:active.length-unique};
}
export function selectedLocation(sections,products,requested){
 const tabs=locationTabs(sections,products);
 return tabs.find(p=>p.id===requested)?.id||tabs[0]?.id||'';
}
export function stockPage(items,page=0,size=30){
 const pages=Math.max(1,Math.ceil(items.length/size));
 const index=Math.min(pages-1,Math.max(0,Math.floor(Number(page)||0)));
 return {items:items.slice(index*size,(index+1)*size),index,pages,start:items.length?index*size+1:0,end:Math.min((index+1)*size,items.length)};
}

// Full active catalogue valuation, independent of location selection, search or pagination.
export function stockValues(products,baselines,sections){
 const byLocation=new Map(sections.map(s=>[s.id,0]));
 let duplicate=false;
 const seen=new Set();
 for(const p of products){
   if(p.archived||!byLocation.has(p.section))continue;
   const key=stockIdentity(p.section,p.barcode,p.name);
   if(seen.has(key)){duplicate=true;continue;}
   seen.add(key);
   const value=valueOf(baselines.get(p.id),p.costPrice);
   if(value!==undefined)byLocation.set(p.section,byLocation.get(p.section)+value);
 }
 // Round each location to pennies so the grand total agrees with the displayed locations.
 let pennies=0;
 for(const [id,value] of byLocation){
   const rounded=Math.round((value+Number.EPSILON)*100);
   pennies+=rounded;
   byLocation.set(id,rounded/100);
 }
 return {byLocation,total:pennies/100,duplicate};
}
