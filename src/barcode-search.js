// Keep name search and exact barcode lookup separate. Preserve leading zeroes.
export function barcodeKey(value){
 const code=String(value??'').trim();
 return /^\d{12,13}$/.test(code)?code.padStart(13,'0'):code;
}
export function matchesSearch(item,name='',barcode=''){
 if(barcode){const stored=barcodeKey(item.barcode);return Boolean(stored)&&stored===barcodeKey(barcode);}
 return String(item.name??'').toLocaleLowerCase().includes(String(name??'').trim().toLocaleLowerCase());
}

export function spotMatches(products,{name='',barcode='',section=''}={}){
 return products.filter(p=>!p.archived&&p.section&&(!section||p.section===section)&&matchesSearch(p,name,barcode)).sort((a,b)=>a.name.localeCompare(b.name)||a.section.localeCompare(b.section));
}
