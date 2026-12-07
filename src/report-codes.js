// Code completeness is about the current active catalogue, not a historical count snapshot.
const clean=v=>typeof v==='string'?v.trim():'';
export function supplierCodeList(product){
 const codes=Array.isArray(product?.supplierCodes)?product.supplierCodes:[];
 const result=codes.filter(x=>clean(x?.supplier)&&clean(x?.code)).map(x=>({supplier:clean(x.supplier),code:clean(x.code)}));
 if(clean(product?.supplier)&&clean(product?.supplierCode))result.push({supplier:clean(product.supplier),code:clean(product.supplierCode)});
 return [...new Map(result.map(x=>[JSON.stringify([x.supplier,x.code]),x])).values()];
}
export function attachCodes(rows,products){
 const active=new Map(products.filter(p=>!p.archived).map(p=>[p.id,p]));
 return rows.map(row=>{const p=active.get(row.id),codes=supplierCodeList(p);return {...row,codeActive:Boolean(p),codeIdentity:p?.masterId||p?.id||row.id,currentBarcode:clean(p?.barcode),supplierCode:codes.map(x=>x.supplier+': '+x.code).join(' · ')};});
}
export function matchesCodeFilter(row,filter){
 if(!filter||filter==='all')return true;
 if(!row.codeActive)return false;
 const barcode=Boolean(row.currentBarcode),supplier=Boolean(row.supplierCode);
 switch(filter){case 'missingBarcode':return !barcode;case 'missingSupplierCode':return !supplier;case 'missingEitherCode':return !barcode||!supplier;case 'missingBothCodes':return !barcode&&!supplier;case 'bothCodesPresent':return barcode&&supplier;default:return true;}
}
export const codeFilters=['all','missingBarcode','missingSupplierCode','missingEitherCode','missingBothCodes','bothCodesPresent'];
export function codeSummary(rows){
 const unique=new Map();
 for(const r of rows.filter(r=>r.codeActive)){const old=unique.get(r.codeIdentity||r.id);if(!old)unique.set(r.codeIdentity||r.id,r);}
 const items=[...unique.values()];
 return {total:items.length,missingBarcode:items.filter(r=>!r.currentBarcode).length,missingSupplierCode:items.filter(r=>!r.supplierCode).length};
}
