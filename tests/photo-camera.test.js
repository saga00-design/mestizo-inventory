import {test} from 'node:test';import assert from 'node:assert/strict';import {captureSize,stopTracks} from '../src/photo-camera.js';
test('camera captures preserve aspect ratio and limit resolution',()=>{assert.deepEqual(captureSize(4000,3000),{width:2200,height:1650});assert.deepEqual(captureSize(1080,1920),{width:1080,height:1920});assert.throws(()=>captureSize(0,100));});
test('closing a camera stops all media tracks',()=>{let n=0;stopTracks({getTracks:()=>[{stop:()=>n++},{stop:()=>n++}]});assert.equal(n,2);stopTracks(null);});
