// Experimental local visual similarity: no remote model, service or uploads.
// Crop foreground against corner colour, compare normalized colour, edges and proportions.
const N=48;
export const usablePhoto=v=>typeof v==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v);
export function descriptor(rgba,w,h){
 if(w<2||h<2||rgba.length!==w*h*4)throw Error('visualScanError');
 const pixel=(x,y)=>4*(y*w+x),corners=[pixel(0,0),pixel(w-1,0),pixel(0,h-1),pixel(w-1,h-1)];
 const bg=[0,1,2].map(k=>corners.reduce((s,i)=>s+rgba[i+k],0)/4);
 const mask=new Float32Array(w*h);let minX=w,minY=h,maxX=-1,maxY=-1;
 const lum=i=>.299*rgba[i]+.587*rgba[i+1]+.114*rgba[i+2];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=pixel(x,y),diff=Math.hypot(...bg.map((v,k)=>rgba[i+k]-v))/441;const edge=Math.max(x>0?Math.abs(lum(i)-lum(i-4)):0,y>0?Math.abs(lum(i)-lum(i-4*w)):0)/255;const weight=Math.max(diff,edge*1.4);mask[y*w+x]=weight;if(weight>.13){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}}
 if(maxX-minX<2||maxY-minY<2)throw Error('visualScanError');
 const cw=maxX-minX+1,ch=maxY-minY+1,grid=new Float32Array(64),edges=new Float32Array(64),hist=new Float32Array(64);let weightSum=0;
 for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){const i=pixel(x,y),weight=mask[y*w+x],cell=Math.min(7,Math.floor((y-minY)*8/ch))*8+Math.min(7,Math.floor((x-minX)*8/cw));grid[cell]+=weight;edges[cell]+=Math.max(x>minX?Math.abs(lum(i)-lum(i-4)):0,y>minY?Math.abs(lum(i)-lum(i-4*w)):0)/255;const bin=Math.min(3,rgba[i]>>6)*16+Math.min(3,rgba[i+1]>>6)*4+Math.min(3,rgba[i+2]>>6);hist[bin]+=weight;weightSum+=weight;}
 const norm=v=>{const sum=v.reduce((a,b)=>a+b,0)||1;return Array.from(v,x=>x/sum);};
 if(weightSum<1)throw Error('visualScanError');
 return {grid:norm(grid),edges:norm(edges),hist:norm(hist),aspect:Math.log(cw/ch)};
}
export function visualDistance(a,b){const d=(x,y)=>x.reduce((s,v,i)=>s+Math.abs(v-y[i]),0)/2;return .4*d(a.grid,b.grid)+.3*d(a.edges,b.edges)+.2*d(a.hist,b.hist)+.1*Math.min(1,Math.abs(a.aspect-b.aspect));}
export function rankVisual(query,candidates,limit=3){
 return candidates.map(c=>({...c,distance:visualDistance(query,c.descriptor)})).sort((a,b)=>a.distance-b.distance||String(a.name).localeCompare(String(b.name))).slice(0,limit);
}
async function pixels(source){
 let bitmap;
 try{bitmap=await createImageBitmap(source);const canvas=document.createElement('canvas');const factor=N/Math.max(bitmap.width,bitmap.height);canvas.width=Math.max(2,Math.round(bitmap.width*factor));canvas.height=Math.max(2,Math.round(bitmap.height*factor));const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);return descriptor(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);}finally{bitmap?.close();}
}
export async function matchVisual(file,products,onProgress=()=>{},cancelled=()=>false){
 if(!file?.type.startsWith('image/')||file.size>15000000)throw Error('visualScanError');
 const query=await pixels(file),groups=new Map();
 for(const p of products.filter(p=>!p.archived&&usablePhoto(p.photo))){const id=p.masterId||p.id,group=groups.get(id)||{id,name:p.name,photo:p.photo,items:[]};group.items.push(p);groups.set(id,group);}
 const cache=new Map(),candidates=[];let done=0;
 for(const g of groups.values()){
  if(cancelled())return [];
  try{let desc=cache.get(g.photo);if(!desc){const bytes=Uint8Array.from(atob(g.photo.slice('data:image/jpeg;base64,'.length)),c=>c.charCodeAt(0));desc=await pixels(new Blob([bytes],{type:'image/jpeg'}));cache.set(g.photo,desc);}candidates.push({...g,descriptor:desc});}catch{}
  onProgress(++done,groups.size);
 }
 return rankVisual(query,candidates);
}
