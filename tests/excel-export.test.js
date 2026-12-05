import assert from 'node:assert/strict';
import {test} from 'node:test';
import {workbookEntries,jpegSize,makeWorkbook} from '../src/excel-export.js';
// Minimal JPEG marker sample to exercise size and embedding. Production uses original full JPEGs.
const bytes=Uint8Array.from([255,216,255,192,0,11,8,0,20,0,40,1,1,17,0,255,217]);
const photo='data:image/jpeg;base64,'+Buffer.from(bytes).toString('base64');
test('workbook groups sections, preserves zero, escapes text and embeds matching original JPEG',async()=>{
  assert.deepEqual(jpegSize(bytes),{w:40,h:20});
  const items=[{section:'Bar Inventory',name:'=test & glass',previous:0,current:2,photo},{section:'Kitchen Inventory',name:'Plate'}];
  const entries=new Map(workbookEntries(items).map(e=>[e.name,e.bytes]));
  assert.match(entries.get('xl/workbook.xml'),/Bar Inventory/);
  assert.match(entries.get('xl/workbook.xml'),/Kitchen Inventory/);
  assert.match(entries.get('xl/worksheets/sheet1.xml'),/r="D4" s="2"><v>0<\/v>/);
  assert.match(entries.get('xl/worksheets/sheet1.xml'),/=test &amp; glass/);
  assert.match(entries.get('xl/worksheets/sheet2.xml'),/No photo/);
  assert.match(entries.get('xl/drawings/drawing1.xml'),/<xdr:row>3<\/xdr:row>/);
  assert.match(entries.get('xl/drawings/_rels/drawing1.xml.rels'),/media\/image1.jpg/);
  assert.deepEqual(entries.get('xl/media/image1.jpg'),bytes);
  assert.equal(entries.has('xl/drawings/drawing2.xml'),false);
  assert.equal(new DataView(await makeWorkbook(items).arrayBuffer()).getUint32(0,true),0x04034b50);
});
