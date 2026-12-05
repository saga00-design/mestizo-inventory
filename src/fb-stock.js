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
