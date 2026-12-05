import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stockIdentity,stableStockId,duplicatePlan} from '../src/duplicate-stock.js';
test('same product in three locations stays separate; only identical copies archived',()=>{
 const rows=['bar-1','bar-2','bodega-esquina'].flatMap(section=>['a','b'].map(suffix=>({id:section+suffix,section,name:'Drink',unit:'stock unit',costPrice:12,archived:false})));
 const quantities=new Map(rows.map(r=>[r.id,2]));
 assert.equal(duplicatePlan(rows,quantities).matches.length,3);
 quantities.set('bar-1b',3);
 const plan=duplicatePlan(rows,quantities);
 assert.equal(plan.matches.length,2);assert.equal(plan.conflicts.length,1);
 assert.notEqual(stableStockId(stockIdentity('bar-1','','Drink')),stableStockId(stockIdentity('bar-2','','Drink')));
 assert.equal(stableStockId(stockIdentity('bar-1','','Drink')),stableStockId(stockIdentity('bar-1','','drink')));
});
test('unknown counts and zero differ; edits and price differences are protected',()=>{
 const a={id:'a',section:'bar',name:'Drink',costPrice:0,notes:''};
 const b={...a,id:'b',notes:'changed'};
 assert.equal(duplicatePlan([a,b],new Map()).conflicts.length,1);
 assert.equal(duplicatePlan([a,{...a,id:'b'}],new Map([['a',0]])).conflicts.length,1);
});
