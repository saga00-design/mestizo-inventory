// A drink in two locations is two different stock records.
export const stockIdentity=(section,barcode,name)=>JSON.stringify([String(section||''),String(barcode||'').trim()||String(name||'').trim().toLowerCase()]);
export function stableStockId(key){
  // UTF-8 percent encoding is injective and avoids slash in Firestore document IDs.
  const id='fb-item-'+encodeURIComponent(key);
  if(new TextEncoder().encode(id).length>1400)throw new Error('importInvalid');
  return id;
}
function stable(value){
  if(value===undefined)return null;
  if(value===null||typeof value!=='object')return value;
  if(Array.isArray(value))return value.map(stable);
  return Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])]));
}
export function fingerprint(product,quantity){
  const {id,updatedAt,updatedBy,archived,duplicateOf,...fields}=product;
  // Missing optional text fields and empty strings are equivalent, but zero and unknown costs/counts are not.
  for(const key of ['photo','notes','barcode','location','supplier','countDate'])fields[key]=fields[key]??'';
  return JSON.stringify(stable({fields,quantity}));
}
export function duplicatePlan(products,baselines){
  const groups=new Map();
  for(const row of products.filter(p=>!p.archived)){
    if(!row.section||!row.name)continue;
    const key=stockIdentity(row.section,row.barcode,row.name);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  const matches=[],conflicts=[];
  for(const [key,rows] of groups){
    if(rows.length<2)continue;
    rows.sort((a,b)=>{
      const time=x=>x.updatedAt?.seconds??Number.MAX_SAFE_INTEGER;
      return time(a)-time(b)||a.id.localeCompare(b.id);
    });
    const keep=rows[0],signature=fingerprint(keep,baselines.get(keep.id));
    if(!rows.every(row=>fingerprint(row,baselines.get(row.id))===signature)){
      conflicts.push({key,name:keep.name,section:keep.section,ids:rows.map(r=>r.id)});continue;
    }
    for(const row of rows.slice(1))matches.push({key,keep:keep.id,remove:row.id,signature});
  }
  return {matches,conflicts};
}
