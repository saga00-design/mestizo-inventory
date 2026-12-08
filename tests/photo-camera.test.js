import {test} from 'node:test';import assert from 'node:assert/strict';import {captureSize,stopTracks,productCrop,productFit} from '../src/photo-camera.js';
test('camera captures preserve aspect ratio and limit resolution',()=>{assert.deepEqual(captureSize(4000,3000),{width:2200,height:1650});assert.deepEqual(captureSize(1080,1920),{width:1080,height:1920});assert.throws(()=>captureSize(0,100));});
test('closing a camera stops all media tracks',()=>{let n=0;stopTracks({getTracks:()=>[{stop:()=>n++},{stop:()=>n++}]});assert.equal(n,2);stopTracks(null);});

test('3:2 viewfinder crop preserves shape in landscape and portrait',()=>{const a=productCrop(1920,1080);assert.deepEqual(a,{sx:150,sy:0,sw:1620,sh:1080,width:1620,height:1080});const b=productCrop(1080,1920);assert.equal(b.sy,600);assert.equal(b.width/b.height,1.5);const c=productCrop(4000,3000);assert.equal(c.width/c.height,1.5);assert.ok(c.width<=2200);});
test('saved gallery images fit 3:2 without clipping',()=>{const a=productFit(1000,2000);assert.equal(a.width/a.height,1.5);assert.equal(a.h,186);assert.equal(a.w,93);assert.equal(a.x,93);const b=productFit(1500,1000);assert.equal(b.w,279);assert.equal(b.h,186);});
