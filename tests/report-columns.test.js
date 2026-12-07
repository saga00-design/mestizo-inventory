import {test} from 'node:test';
import assert from 'node:assert/strict';
import {columns,defaults,normalize,loadColumns,saveColumns} from '../src/report-columns.js';
test('default, custom and full selection',()=>{assert.deepEqual(normalize(),defaults);assert.deepEqual(normalize(['quantity','invalid','quantity']),['product','quantity']);assert.deepEqual(normalize([]),['product']);assert.equal(normalize(columns.map(c=>c[0])).length,16);});
test('preferences isolated by account and inventory',()=>{const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};saveColumns(storage,'a','fb',['purchase','quantity']);assert.deepEqual(loadColumns(storage,'a','fb'),['product','purchase','quantity']);assert.deepEqual(loadColumns(storage,'a','kg'),defaults);assert.deepEqual(loadColumns(storage,'b','fb'),defaults);});
