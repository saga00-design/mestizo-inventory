import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchesSearch,barcodeKey} from '../src/barcode-search.js';
test('separate name and exact barcode lookup',()=>{
 const p={name:'Corona Extra',barcode:'0123456789012'};
 assert.equal(matchesSearch(p,'corona'),true);
 assert.equal(matchesSearch(p,'012345'),false);
 assert.equal(matchesSearch(p,'','0123456789012'),true);
 assert.equal(matchesSearch(p,'','123456789012'),true);
 assert.equal(matchesSearch(p,'','012345'),false);
 assert.equal(matchesSearch({name:'0123456789012'},'','0123456789012'),false);
 assert.equal(matchesSearch(p,'different','0123456789012'),true);
 assert.equal(barcodeKey('0012345'),'0012345');
});

import {spotMatches} from '../src/barcode-search.js';
test('spot count filters name, exact barcode, and explicit location; excludes archived',()=>{const products=[{id:'a',name:'Corona',barcode:'0123456789012',section:'bar-1'},{id:'b',name:'Corona',barcode:'0123456789012',section:'bar-2'},{id:'c',name:'Corona',barcode:'0123456789012',section:'bodega',archived:true},{id:'d',name:'Corona Light',barcode:'2222222222222',section:'bar-1'}];assert.deepEqual(spotMatches(products,{barcode:'123456789012'}).map(p=>p.id),['a','b']);assert.deepEqual(spotMatches(products,{barcode:'123456789012',section:'bar-2'}).map(p=>p.id),['b']);assert.equal(spotMatches(products,{name:'light'}).length,1);assert.equal(spotMatches(products,{barcode:'12345'}).length,0);});
