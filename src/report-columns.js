export const columns=[['section','section'],['photo','currentPhoto'],['product','name'],['barcode','currentBarcode'],['supplierCode','supplierCode'],['unit','unit'],['countState','countStatus'],['previous','previous'],['purchase','purchased'],['return','returned'],['transferIn','inbound'],['transferOut','outbound'],['expectedStock','expectedStock'],['quantity','current'],['discrepancy','difference'],['consumption','consumption'],['waste','wasted'],['breakage','broken'],['unclassified','unclassified'],['employee','countedBy'],['countTime','countDate']];
export const defaults=['section','photo','product','countState','previous','quantity','discrepancy'];
export function normalize(keys){const selected=new Set(Array.isArray(keys)?keys:defaults);selected.add('product');return columns.filter(c=>selected.has(c[0])).map(c=>c[0]);}
export function storageKey(uid,rid){return 'mestizo-report-columns-v1:'+JSON.stringify([uid,rid]);}
export function loadColumns(storage,uid,rid){try{const raw=storage.getItem(storageKey(uid,rid)),keys=JSON.parse(raw);if(Array.isArray(keys)){if(!storage.getItem(storageKey(uid,rid)+':discrepancy'))keys.push('discrepancy');if(!storage.getItem(storageKey(uid,rid)+':photo'))keys.push('photo');}return normalize(keys);}catch{return normalize();}}
export function saveColumns(storage,uid,rid,keys){const selected=normalize(keys);try{storage.setItem(storageKey(uid,rid),JSON.stringify(selected));storage.setItem(storageKey(uid,rid)+':discrepancy','1');storage.setItem(storageKey(uid,rid)+':photo','1');}catch{}return selected;}

export function discrepancy(previous,current){if(!Number.isFinite(previous)||!Number.isFinite(current))return undefined;const value=current-previous;return Number(value.toFixed(6));}

// The row number is a display-only column immediately before Product, not a saved preference.
export function numberedColumns(visible){return visible.flatMap(col=>col[0]==='product'?[['rowNumber',''],col]:[col]);}
