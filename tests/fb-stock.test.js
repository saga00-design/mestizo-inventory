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

import {parseInventoryRows} from '../src/spreadsheets.js';
test('681 CSV rows remain distinct by location; supplier and costs retained',()=>{
 const header=['name','category','unit','location','barcode','section','quantity','supplier','cost_price','notes','source_total_cost'];
 const data=drinkSections.flatMap(section=>Array.from({length:227},(_,i)=>['Drink '+i,'Beverage','stock unit',section.name,'',section.name,i===0?'':i===1?'0':'1.5','LWC','12.5','Test note','18.75']));
 const rows=parseInventoryRows([header,...data],drinkSections,[],'',true);
 assert.equal(rows.length,681);assert.equal(new Set(rows.map(r=>r.id)).size,681);
 assert.equal(rows[0].baseline,undefined);assert.equal(rows[1].baseline,0);assert.equal(rows[2].baseline,1.5);
 assert.equal(rows[2].fields.supplier,'LWC');assert.equal(rows[2].fields.costPrice,12.5);assert.equal(rows[2].fields.sourceTotalCost,18.75);
 assert.equal(rows.filter(r=>r.fields.section==='bar-2').length,227);
});
