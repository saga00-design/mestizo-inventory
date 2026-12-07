export const columns=[['section','section'],['product','name'],['unit','unit'],['countState','countStatus'],['previous','previous'],['purchase','purchased'],['return','returned'],['transferIn','inbound'],['transferOut','outbound'],['quantity','current'],['consumption','consumption'],['waste','wasted'],['breakage','broken'],['unclassified','unclassified'],['employee','countedBy'],['countTime','countDate']];
export const defaults=['section','product','countState','previous','quantity'];
export function normalize(keys){const selected=new Set(Array.isArray(keys)?keys:defaults);selected.add('product');return columns.filter(c=>selected.has(c[0])).map(c=>c[0]);}
export function storageKey(uid,rid){return 'mestizo-report-columns-v1:'+JSON.stringify([uid,rid]);}
export function loadColumns(storage,uid,rid){try{return normalize(JSON.parse(storage.getItem(storageKey(uid,rid))));}catch{return normalize();}}
export function saveColumns(storage,uid,rid,keys){const selected=normalize(keys);try{storage.setItem(storageKey(uid,rid),JSON.stringify(selected));}catch{}return selected;}
