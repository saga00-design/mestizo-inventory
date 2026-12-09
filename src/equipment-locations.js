import {masterLocations,isMaster} from './master-stock.js';
export const equipmentMode=venue=>venue?.equipmentLocations==='bar-locations-v1';
export const barIds=masterLocations.map(x=>x.id);
export function migrationPlan(products,sections,baselines){
 const bar=sections.filter(s=>!s.archived&&String(s.name).trim().toLowerCase()==='bar inventory');
 if(bar.length!==1||sections.some(s=>barIds.includes(s.id)||masterLocations.some(l=>l.name.toLowerCase()===String(s.name).trim().toLowerCase())))throw Error('equipmentLocationConflict');
 const old=bar[0],rows=products.filter(p=>p.section===old.id);
 if(!rows.length||rows.some(isMaster)||new Set(rows.filter(p=>!p.archived).map(p=>String(p.name).trim().normalize('NFKC').toLowerCase())).size!==rows.filter(p=>!p.archived).length)throw Error('equipmentLocationConflict');
 const base=new Map(baselines.map(b=>[b.id,b.quantity]));
 const converted=rows.map(p=>{const {id,section,location,updatedAt,updatedBy,...shared}=p,legacy=base.get(id);
 return {id,fields:{...shared,stockModel:'master-v1',legacyEquipmentSection:section,...(typeof legacy==='number'?{legacyCombinedQuantity:legacy}:{}),locations:Object.fromEntries(barIds.map(id=>[id,{}]))}};});
 if(converted.length>300||JSON.stringify(converted).length>7000000)throw Error('equipmentLocationConflict');
 return {old,sections:masterLocations.map(l=>({id:l.id,name:l.name,department:old.department,archived:false})),converted};
}
export function combinedEquipment(products,quantities){
 const groups=new Map();
 for(const p of products.filter(p=>!p.archived&&p.masterId&&barIds.includes(p.section))){const g=groups.get(p.masterId)||{id:p.masterId,name:p.name,category:p.category,unit:p.unit,photo:p.photo,barcode:p.barcode,supplierCodes:p.supplierCodes,legacy:p.legacyCombinedQuantity,values:{},productIds:{}};g.values[p.section]=quantities.get(p.id);g.productIds[p.section]=p.id;groups.set(p.masterId,g);}
 return [...groups.values()].map(g=>({...g,total:barIds.every(k=>typeof g.values[k]==='number'&&Number.isFinite(g.values[k]))?barIds.reduce((a,k)=>a+g.values[k],0):undefined})).sort((a,b)=>a.name.localeCompare(b.name));
}
