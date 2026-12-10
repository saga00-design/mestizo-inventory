export const foodAreas=[{id:'food-dry',name:'Secos/ Dry store',department:'food'},{id:'food-cold',name:'Cuarto frio/ cold room',department:'food'},{id:'food-fridge',name:'Refrigerador/ Fridge',department:'food'}];
export const foodIds=foodAreas.map(a=>a.id);
export const isFoodSection=id=>id==='food'||foodIds.includes(id);
const clean=x=>String(x??'').trim();
const key=x=>clean(x).normalize('NFKC').toLowerCase();
export function parseFoodRows(range){
 const [header=[],...rows]=range,cols=header.map(x=>key(x).replace(/^\uFEFF/,''));
 if(!['item name','size','cost','bodega esquina','area'].every(k=>cols.includes(k)))throw Error('foodImportInvalid');
 const result=[],seen=new Set();
 for(const row of rows){
  const x=Object.fromEntries(cols.map((k,j)=>[k,clean(row[j])]));
  if(!x['item name']||['date','name','signature','faltantes','item name'].includes(key(x['item name']))&&!x.area)continue;
  const area=foodAreas.find(a=>key(a.name)===key(x.area)),unit=key(x.size)==='kg'?'kg':key(x.size)==='lt'?'L':key(x.size)==='unit'?'each':null;
  const cost=Number(x.cost),name=x['item name'],id='food-'+encodeURIComponent(key(name));
  if(!area||!unit||!x.cost||!Number.isFinite(cost)||cost<0||cost>1000000||name.length>120||seen.has(id))throw Error('foodImportInvalid');
  seen.add(id);
  // This is catalogue setup, never a physical stock observation.
  const category=x.category||area.name;if(category.length>80)throw Error('foodImportInvalid');
  result.push({id,fields:{name,category,unit,section:area.id,location:'Bodega Esquina',costPrice:cost,barcode:'',photo:'',notes:'',supplier:'',archived:false}});
 }
 if(!result.length)throw Error('foodImportInvalid');return result;
}
