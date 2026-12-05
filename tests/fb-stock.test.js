import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drinkSections,stockNumber,valueOf,fbFields,locationTabs} from '../src/fb-stock.js';
test('locations, missing and zero quantities and costs',()=>{
 assert.deepEqual(drinkSections.map(p=>p.name),['Bar 1','Bar 2','Bodega Esquina']);
 assert.equal(stockNumber(''),undefined);assert.equal(stockNumber('0'),0);
 assert.equal(valueOf(undefined,12),undefined);assert.equal(valueOf(0,12),0);assert.equal(valueOf(2.5,12),30);
 assert.deepEqual(fbFields({supplier:'LWC',cost_price:'0',notes:'check',source_total_cost:'0'}),{supplier:'LWC',notes:'check',costPrice:0,sourceTotalCost:0});
 assert.throws(()=>stockNumber('-1'));
 assert.equal(locationTabs([...drinkSections,{id:'food',name:'Food'}],[]).length,3);
});
