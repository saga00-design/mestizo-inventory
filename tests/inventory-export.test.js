import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportRows, makeZip } from '../src/inventory-export.js';
const photo='data:image/jpeg;base64,/9j/2Q==';
test('exports zero, blank, notes, image data and matched image files',()=>{
  const records=[{id:'one',name:'Large bowl',previous:0,current:undefined,notes:'Check',photo},{id:'two',name:'Glass',current:0}];
  const plain=exportRows(records);
  assert.equal(plain.rows[1][8],0);assert.equal(plain.rows[1][9],'');assert.equal(plain.rows[1][15],photo);assert.equal(plain.rows[2][9],0);
  const packed=exportRows(records,true);
  assert.equal(packed.rows[1][15],'photos/0001.jpg');assert.equal(packed.files.length,1);assert.deepEqual([...packed.files[0].bytes],[255,216,255,217]);assert.equal(packed.rows[2][15],'');
  assert.throws(()=>exportRows([{photo:'https://example.org/photo.jpg'}],true));
});
test('ZIP has valid local headers, offsets, CRC and central directory',async()=>{
  const zip=makeZip([{name:'inventory.csv',bytes:'123456789'},{name:'photos/0001.jpg',bytes:new Uint8Array([255,216,255,217])}]);
  const bytes=new Uint8Array(await zip.arrayBuffer()),v=new DataView(bytes.buffer);
  assert.equal(v.getUint32(0,true),0x04034b50);assert.equal(v.getUint32(14,true),0xcbf43926);
  const end=bytes.length-22;assert.equal(v.getUint32(end,true),0x06054b50);assert.equal(v.getUint16(end+10,true),2);
  const center=v.getUint32(end+16,true);assert.equal(v.getUint32(center,true),0x02014b50);assert.equal(v.getUint32(center+42,true),0);
  const second=center+46+'inventory.csv'.length;assert.equal(v.getUint32(second,true),0x02014b50);assert.equal(v.getUint32(v.getUint32(second+42,true),true),0x04034b50);
});
