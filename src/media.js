import {productFit} from './photo-camera.js';
export async function scanVideo(video, onResult) {
  const { BrowserMultiFormatReader } = await import('@zxing/browser');
  const reader = new BrowserMultiFormatReader();
  let handled = false;
  return reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, video,
    (result, _error, controls) => {
      if (!result || handled) return;
      handled = true;
      controls.stop();
      onResult(result.getText());
    });
}
export async function lookupBarcode(barcode) {
  const providers = [
    [`https://world.openfoodfacts.org/api/v0/product/${encodeURIComponent(barcode)}.json`,
      data => data.status === 1 && (data.product?.product_name_en || data.product?.product_name || data.product?.generic_name)],
    [`https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(barcode)}`,
      data => data.items?.[0]?.title],
  ];
  for (const [url, name] of providers) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      const result = name(await response.json());
      if (result) return result;
    } catch {
      // The other provider and manual entry remain available.
    }
  }
  return '';
}
// Explicitly selected invoice image, processed in the browser. Never post automatically.
export async function readInvoiceImage(file,onProgress=()=>{}){
 if(!file?.type.startsWith('image/')||file.size>15000000)throw Error('invoiceScanError');
 const {createWorker}=await import('tesseract.js');
 const worker=await createWorker('eng',1,{logger:m=>{if(m.status==='recognizing text')onProgress(Math.round(m.progress*100));}});
 try{const {data}=await worker.recognize(file);return data.text.slice(0,50000);}finally{await worker.terminate();}
}
export async function readLabel(file) {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const { data } = await worker.recognize(file);
    return data.text.split('\n').map(line => line.trim()).filter(Boolean).slice(0, 2).join(' ').slice(0, 120);
  } finally {
    await worker.terminate();
  }
}
export async function compressPhoto(file) {
  try {
    if (!file.type.startsWith('image/') || file.size > 15_000_000) throw new Error();
    const image = await createImageBitmap(file);
    try {
      const canvas = document.createElement('canvas');
      const frame=productFit(image.width,image.height);
      canvas.width=frame.width;canvas.height=frame.height;
      const ctx=canvas.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,frame.x,frame.y,frame.w,frame.h);
      const photo = canvas.toDataURL('image/jpeg', 0.65);
      if (photo.length > 85000) throw new Error();
      return photo;
    } finally {
      image.close();
    }
  } catch {
    throw new Error('photoError');
  }
}
