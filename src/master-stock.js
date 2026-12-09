import { drinkSections,stockNumber } from './fb-stock.js';
export const masterLocations=drinkSections.map(s=>({...s,prefix:s.id.replaceAll('-','_')}));
const clean=v=>String(v??'').trim();
export const masterKey=name=>clean(name).normalize('NFKC').toLowerCase();
export const masterId=name=>'drink-'+encodeURIComponent(masterKey(name));
export const isMaster=p=>p?.stockModel==='master-v1';
export const masterMode=venue=>venue?.stockModel==='master-v1';
export function parseMasterRows(range){
 const [header=[],...rows]=range;
 const keys=header.map(v=>clean(v).replace(/^\uFEFF/,'').toLowerCase());
 const required=['name','category','unit',...masterLocations.flatMap(s=>['quantity','supplier','cost_price','source_total_cost'].map(k=>s.prefix+'_'+k))];
 if(!required.every(k=>keys.includes(k))||new Set(keys).size!==keys.length)throw new Error('masterImportInvalid');
 const result=[],seen=new Set();
 for(const row of rows){
  const x=Object.fromEntries(keys.map((k,i)=>[k,clean(row[i])]));
  if(!Object.values(x).some(Boolean))continue;
  const id=masterId(x.name);
  if(!x.name||x.name.length>120||!x.category||x.category.length>80||!x.unit||x.unit.length>40||seen.has(id)||(x.notes||'').length>1000||id.length>1400)throw new Error('masterImportInvalid');
  seen.add(id);
  const locations={};
  for(const s of masterLocations){
    const supplier=x[s.prefix+'_supplier'],quantity=stockNumber(x[s.prefix+'_quantity']),costPrice=stockNumber(x[s.prefix+'_cost_price']),sourceTotalCost=stockNumber(x[s.prefix+'_source_total_cost'],1000000000);
    if(supplier.length>120)throw new Error('masterImportInvalid');
    locations[s.id]={supplier,...(quantity===undefined?{}:{quantity}),...(costPrice===undefined?{}:{costPrice}),...(sourceTotalCost===undefined?{}:{sourceTotalCost})};
  }
  result.push({id,fields:{stockModel:'master-v1',name:x.name,category:x.category,unit:x.unit,barcode:'',photo:'',notes:x.notes||'',archived:false,locations}});
 }
 if(!result.length)throw new Error('masterImportInvalid');
 return result;
}
// Virtual location rows are only for existing UI and session APIs. They are never written to products.
export function projectStock(raw,baselines,sections){
 const quantities=new Map(baselines.map(b=>[b.id,b.quantity])),products=[];
 for(const item of raw){
  if(!isMaster(item)){products.push(item);continue;}
  const {id,locations,...shared}=item;
  for(const loc of masterLocations){
   const part=sections.find(s=>s.id===loc.id&&!s.archived);
   if(!part)continue;
   const details=locations?.[loc.id]||{};
   const {quantity,...rest}=details;
   const virtualId=loc.id+'~'+id;
   products.push({...shared,...rest,id:virtualId,masterId:id,section:part.id,location:part.name});
   if(quantity!==undefined)quantities.set(virtualId,quantity);
  }
 }
 return {products,quantities};
}
export function masterCount(rows){
 return new Set(rows.filter(p=>!p.archived).map(p=>p.masterId||p.id)).size;
}
export function masterEdit(old,fields,section,quantity,cost,supplier){
 const locations=Object.fromEntries(masterLocations.map(s=>[s.id,{...(old?.locations?.[s.id]||{})}]));
 if(!Object.hasOwn(locations,section))throw new Error('inventoryAccess');
 const loc={...locations[section],supplier:String(supplier||'').trim()};
 if(quantity===undefined)delete loc.quantity;else loc.quantity=quantity;
 if(cost===undefined)delete loc.costPrice;else loc.costPrice=cost;
 locations[section]=loc;
 return {...(old?.legacyEquipmentSection?{legacyEquipmentSection:old.legacyEquipmentSection}:{}),...(typeof old?.legacyCombinedQuantity==='number'?{legacyCombinedQuantity:old.legacyCombinedQuantity}:{}),...fields,stockModel:'master-v1',locations};
}

// Never silently mix the old per-location drinks ledger with the master catalogue.
export function masterReadiness(products,sections,sessions){
 const food=new Set(sections.filter(s=>s.department==='food'&&!s.archived).map(s=>s.id));
 const legacy=products.filter(p=>!isMaster(p)&&!food.has(p.section));
 const conflicts=masterLocations.filter(loc=>sections.some(s=>(s.id===loc.id&&(s.archived||s.department!=='beverage'||String(s.name||'').trim().toLowerCase()!==loc.name.toLowerCase()))||(s.id!==loc.id&&!s.archived&&String(s.name||'').trim().toLowerCase()===loc.name.toLowerCase())));
 return {legacy:legacy.length,conflicts:conflicts.map(s=>s.name),open:sessions.some(s=>s.status==='open')};
}
