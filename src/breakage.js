export const reasons=['accidental','customer','washing','damaged','other'];
export const validEvidence=photo=>typeof photo==='string'&&photo.length<=85000&&(photo===''||/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo));
export function breakageRequest(values,products,evidence=''){
 const item=products.find(p=>p.id===values.product&&!p.archived&&p.section),q=Number(values.quantity),note=String(values.note||'').trim(),date=String(values.date||''),d=new Date(date+'T00:00:00Z');
 if(!item||!Number.isInteger(q)||q<1||q>1000000||!reasons.includes(values.reason)||note.length>1000||!validEvidence(evidence)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date||(values.reason==='other'&&!note))throw Error('breakageInvalid');
 return {productId:item.id,masterId:item.masterId||'',section:item.section,name:item.name,unit:item.unit,quantity:q,reason:values.reason,note,date,month:date.slice(0,7),evidence,status:'pending'};
}
export function breakageCatalog(products,sections){
 return products.filter(p=>!p.archived&&p.section&&sections.some(s=>s.id===p.section&&!s.archived)).map(p=>({id:p.id,fields:{productId:p.id,masterId:p.masterId||'',section:p.section,location:sections.find(s=>s.id===p.section).name,name:p.name,unit:p.unit,category:p.category||'',barcode:p.barcode||'',photo:validEvidence(p.photo)?p.photo:''}}));
}
export function breakageLedger(request,product){
 if(!product||product.archived||product.name!==request.name||product.unit!==request.unit||product.id!==request.productId||product.section!==request.section||(product.masterId||'')!==request.masterId)throw Error('breakageInvalid');
 const cost=product.costPrice;
 const line={productId:request.productId,masterId:request.masterId,section:request.section,name:request.name,unit:request.unit,quantity:request.quantity,breakageReason:request.reason,recordedBy:request.updatedBy,...(typeof cost==='number'&&Number.isFinite(cost)&&cost>=0?{replacementUnitCost:cost}:{})};
 return {kind:'breakage',date:request.date,month:request.month,supplier:'',invoiceNumber:'',note:request.note,lines:[line],net:0};
}
export function breakageSummary(ledger){
 const lines=ledger.filter(e=>e.kind==='breakage').flatMap(e=>e.lines.map(l=>({...l,date:e.date,actor:l.recordedBy||e.updatedBy,reason:l.breakageReason||'',cost:typeof l.replacementUnitCost==='number'?l.replacementUnitCost*l.quantity:undefined})));
 return {lines,quantity:lines.reduce((n,l)=>n+l.quantity,0),knownCost:lines.reduce((n,l)=>n+(l.cost??0),0),missingCost:lines.filter(l=>l.cost===undefined).length};
}
