const trim=v=>String(v??'').trim();
export const supplierKey=v=>trim(v).normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
export const codeKey=v=>trim(v).normalize('NFKC').toUpperCase();
const identity=p=>p.masterId||p.id;
export const mappings=p=>Array.isArray(p?.supplierCodes)?p.supplierCodes.filter(m=>trim(m.supplier)&&trim(m.code)):[];
export function readMappings(values,unit){
 const rows=Object.keys(values).filter(k=>/^sc_supplier_\d+$/.test(k)).map(k=>k.slice(12)),out=[],seen=new Set();
 if(rows.length>30)throw Error('supplierCodeInvalid');
 for(const i of rows){const supplier=trim(values['sc_supplier_'+i]),code=trim(values['sc_code_'+i]),description=trim(values['sc_description_'+i]),pack=trim(values['sc_pack_'+i]);
 if(!supplier&&!code&&!description&&!pack)continue;
 const size=Number(pack),key=JSON.stringify([supplierKey(supplier),codeKey(code)]);
 if(!supplier||!code||supplier.length>120||code.length>100||description.length>160||!pack||!Number.isFinite(size)||size<=0||size>1000000||seen.has(key))throw Error('supplierCodeInvalid');
 seen.add(key);out.push({supplier,code,description,packSize:size,unit});}
 return out;
}
export function checkMappings(products,id,entries){
 for(const m of entries)if(products.some(p=>!p.archived&&identity(p)!==id&&mappings(p).some(x=>supplierKey(x.supplier)===supplierKey(m.supplier)&&codeKey(x.code)===codeKey(m.code))))throw Error('supplierCodeDuplicate');
}
export function lookupSupplierCode(products,supplier,code,section=''){
 if(!supplierKey(supplier)||!codeKey(code))return [];
 const matches=products.filter(p=>!p.archived&&p.section).flatMap(p=>mappings(p).filter(m=>supplierKey(m.supplier)===supplierKey(supplier)&&codeKey(m.code)===codeKey(code)).map(mapping=>({product:p,mapping})));
 if(new Set(matches.map(x=>identity(x.product))).size>1)throw Error('supplierCodeDuplicate');
 return matches.filter(x=>(!section||x.product.section===section)&&x.mapping.unit===x.product.unit&&Number.isFinite(x.mapping.packSize)&&x.mapping.packSize>0);
}
export function invoiceConversion(q,c,pack){
 if([q,c,pack].some(x=>!Number.isFinite(x))||q<=0||c<0||pack<=0||q*pack>1000000||c>1000000||c/pack>1000000)throw Error('supplierCodeInvalid');
 const quantity=Number((q*pack).toFixed(8));if(quantity<=0)throw Error('supplierCodeInvalid');
 return {quantity,cost:c/pack,invoiceQuantity:q,invoiceUnitCost:c,packSize:pack,lineNet:Math.round(q*c*100)/100};
}
export function invoiceCodeHints(line,products,supplier,section=''){
 const tokens=codeKey(line).split(/\s+/).flatMap(t=>[t,t.replace(/^[,;:([{]+|[,;:.)\]}]+$/g,'')]);
 const codes=[...new Set(products.flatMap(p=>mappings(p).filter(m=>supplierKey(m.supplier)===supplierKey(supplier)&&tokens.includes(codeKey(m.code))).map(m=>codeKey(m.code))))];
 if(!codes.length)return null;
 if(codes.length!==1)return {ids:[],method:'conflict',code:codes.join(', ')};
 try{return {ids:lookupSupplierCode(products,supplier,codes[0],section).map(x=>x.product.id),method:'code',code:codes[0]};}catch{return {ids:[],method:'conflict',code:codes[0]};}
}
export function descriptionMatches(line,products,supplier,section=''){
 const n=supplierKey(line);return products.filter(p=>!p.archived&&p.section&&(!section||section===p.section)&&mappings(p).some(m=>supplierKey(m.supplier)===supplierKey(supplier)&&supplierKey(m.description).length>=4&&(' '+n+' ').includes(' '+supplierKey(m.description)+' '))).map(p=>p.id);
}
