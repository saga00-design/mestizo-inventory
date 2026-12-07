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

import {stockTotals,selectedLocation,stockPage} from '../src/fb-stock.js';
test('actual item counts, location selection, and pagination',()=>{
 const rows=drinkSections.flatMap(s=>Array.from({length:227},(_,i)=>({id:s.id+i,section:s.id,name:'Drink '+i})));
 const doubled=[...rows,...rows.map(r=>({...r,id:r.id+'copy'}))];
 assert.deepEqual(stockTotals(doubled),{records:1362,unique:681,duplicates:681});
 assert.deepEqual(stockTotals(rows),{records:681,unique:681,duplicates:0});
 assert.equal(selectedLocation(drinkSections,rows,'all'),'bar-1');
 assert.equal(selectedLocation(drinkSections,rows,'bar-2'),'bar-2');
 const bar=rows.filter(r=>r.section==='bar-1');
 assert.equal(stockPage(bar,0).items.length,30);assert.equal(stockPage(bar,7).items.length,17);assert.equal(stockPage(bar,9).pages,8);
});

import {stockValues} from '../src/fb-stock.js';
test('stock value by location and grand total, excludes unknown and archived, reflects quantity changes',()=>{
 const items=[{id:'a',section:'bar-1',name:'A',costPrice:10},{id:'b',section:'bar-2',name:'A',costPrice:12},{id:'c',section:'bodega-esquina',name:'A',costPrice:7.25},{id:'d',section:'bar-1',name:'D',costPrice:100},{id:'e',section:'bar-1',name:'E'},{id:'f',section:'bar-1',name:'F',costPrice:100,archived:true},{id:'g',section:'bar-2',name:'G',costPrice:0},{id:'h',section:'bar-2',name:'H',costPrice:10}];
 const base=new Map([['a',3],['b',2],['c',4],['e',10],['f',20],['g',15],['h',0]]);
 const first=stockValues(items,base,drinkSections);
 assert.deepEqual([...first.byLocation.values()],[30,24,29]);assert.equal(first.total,83);assert.equal(first.duplicate,false);
 base.set('a',4);assert.equal(stockValues(items,base,drinkSections).total,93);
 assert.equal(stockValues([...items,{...items[0],id:'duplicate'}],base,drinkSections).duplicate,true);
});
