// Adjust only the catalogue quantity, never a monthly counting snapshot.
export const MAX_STOCK=1000000;
export function stepQuantity(current,delta){
 if(delta!==1&&delta!==-1)throw new Error('quantityInvalid');
 if(current!==undefined&&(typeof current!=='number'||!Number.isFinite(current)||current<0||current>MAX_STOCK))throw new Error('quantityInvalid');
 // An unknown quantity remains unknown when subtracting; + explicitly records one.
 if(current===undefined)return delta===1?1:undefined;
 return Math.max(0,Math.min(MAX_STOCK,current+delta));
}

// Counting controls support half units for F&B, while preserving typed decimal values.
export function countStep(current,delta,fractional=false){
 if(![1,-1,...(fractional?[0.5,-0.5]:[])].includes(delta))throw Error('quantityInvalid');
 if(current!==undefined&&(typeof current!=='number'||!Number.isFinite(current)||current<0||current>MAX_STOCK))throw Error('quantityInvalid');
 if(current===undefined)return delta>0?delta:undefined;
 return Math.max(0,Math.min(MAX_STOCK,Number((current+delta).toFixed(8))));
}
