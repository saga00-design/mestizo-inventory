// Explicit camera capture, with native capture fallback if browser permission is denied.
let active=null;
export function captureSize(width,height,max=2200){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1)throw Error('photoError');
 const scale=Math.min(1,max/Math.max(width,height));
 return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}
// Match the visible portrait viewfinder (2:3 width:height), without stretching.
export function productCrop(width,height,max=2200){
 captureSize(width,height,max);
 const sh=Math.min(height,width*1.5),sw=sh*2/3;
 const n=Math.max(1,Math.floor(Math.min(sh,max)/3));
 return {sx:(width-sw)/2,sy:(height-sh)/2,sw,sh,width:2*n,height:3*n};
}
export function productFit(width,height){
 captureSize(width,height);
 const scale=Math.min(186/width,279/height,1),w=width*scale,h=height*scale;
 return {width:186,height:279,x:(186-w)/2,y:(279-h)/2,w,h};
}
export function stopTracks(stream){for(const track of stream?.getTracks?.()||[])track.stop();}
export function closeCamera(){active?.close();}
export async function openCamera(t,onPhoto,{productFrame=false}={}){
 closeCamera();
 const d=document.createElement('dialog');d.className='capture-camera'+(productFrame?' product-frame':'');
 const heading=document.createElement('h2');heading.textContent=t('visualCapture');
 const video=document.createElement('video');video.autoplay=true;video.playsInline=true;video.muted=true;
 const status=document.createElement('p');status.setAttribute('role','status');status.textContent=t('cameraStarting');
 const capture=document.createElement('button');capture.type='button';capture.className='primary';capture.textContent=t('cameraShutter');capture.disabled=true;
 const cancel=document.createElement('button');cancel.type='button';cancel.textContent=t('close');
 const native=document.createElement('input');native.type='file';native.accept='image/*';native.setAttribute('capture','environment');
 const fallback=document.createElement('label');fallback.className='field';fallback.hidden=true;const caption=document.createElement('span');caption.textContent=t('cameraNative');fallback.append(caption,native);
 const controls=document.createElement('div');controls.className='actions';controls.append(capture,cancel);
 d.append(heading,video,status,controls,fallback);
 let stream=null,closed=false;
 const close=()=>{if(closed)return;closed=true;stopTracks(stream);video.srcObject=null;if(active?.close===close)active=null;window.removeEventListener('pagehide',close);if(d.open)d.close();d.remove();};
 active={close};
 const deliver=file=>{if(closed)return;close();onPhoto(file);};
 cancel.addEventListener('click',close);d.addEventListener('cancel',e=>{e.preventDefault();close();});d.addEventListener('close',close);window.addEventListener('pagehide',close);
 native.addEventListener('change',()=>{const file=native.files?.[0];if(file)deliver(file);});
 capture.addEventListener('click',async()=>{if(closed||capture.disabled)return;capture.disabled=true;try{
  const size=productFrame?productCrop(video.videoWidth,video.videoHeight):captureSize(video.videoWidth,video.videoHeight),canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;const ctx=canvas.getContext('2d',{alpha:false});if(productFrame)ctx.drawImage(video,size.sx,size.sy,size.sw,size.sh,0,0,size.width,size.height);else ctx.drawImage(video,0,0,size.width,size.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));if(!blob)throw Error('photoError');deliver(new File([blob],'camera-'+Date.now()+'.jpg',{type:'image/jpeg'}));
 }catch{if(!closed){status.textContent=t('photoError');capture.disabled=false;}}});
 document.body.append(d);d.showModal();
 try{
  const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:productFrame?1280:1920},height:{ideal:productFrame?1920:1080}},audio:false});
  if(closed){stopTracks(acquired);return;}
  stream=acquired;video.srcObject=stream;await video.play();
  if(!closed){capture.disabled=false;status.textContent=t(productFrame?'cameraReadyThreeTwo':'cameraReady');}
 }catch{if(!closed){stopTracks(stream);video.srcObject=null;video.hidden=true;status.textContent=t('cameraPermissionHelp');fallback.hidden=false;}}
}
