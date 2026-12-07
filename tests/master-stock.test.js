import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseMasterRows,masterLocations,projectStock,masterCount,masterEdit} from '../src/master-stock.js';
const header=['name','category','unit',...masterLocations.flatMap(s=>['quantity','supplier','cost_price','source_total_cost'].map(k=>s.prefix+'_'+k)),'notes'];
test('227 documents yield 681 independent location views, not 681 documents',()=>{
 const rows=Array.from({length:227},(_,i)=>['Drink '+i,'Beverage','stock unit',0,'A',12,0,2,'B',13,26,'','C',14,'','note']);
 const pack=parseMasterRows([header,...rows]);
 assert.equal(pack.length,227);
 const raw=pack.map(r=>({id:r.id,...r.fields}));
 const projected=projectStock(raw,[],masterLocations);
 assert.equal(projected.products.length,681);assert.equal(masterCount(projected.products),227);
 assert.equal(projected.quantities.get('bar-1~'+pack[0].id),0);
 assert.equal(projected.quantities.get('bar-2~'+pack[0].id),2);
 assert.equal(projected.quantities.has('bodega-esquina~'+pack[0].id),false);
 assert.equal(projected.products.find(p=>p.id==='bar-2~'+pack[0].id).costPrice,13);
 assert.throws(()=>parseMasterRows([header,rows[0],rows[0]]));
 assert.throws(()=>parseMasterRows([['name','section'],['Drink','Bar 1']]));
 const edit=masterEdit(raw[0],{name:'New name',photo:'shared'},'bar-2',5,20,'New supplier');
 assert.equal(edit.locations['bar-1'].quantity,0);assert.equal(edit.locations['bar-2'].quantity,5);assert.equal(edit.photo,'shared');
});

import {masterReadiness} from '../src/master-stock.js';
test('empty legacy workspace can upgrade; old drinks, location conflicts and open counts block',()=>{
 const sections=[...masterLocations,{id:'food',name:'Food',department:'food'}];
 assert.deepEqual(masterReadiness([],sections,[]),{legacy:0,conflicts:[],open:false});
 assert.equal(masterReadiness([{id:'f',section:'food'}],sections,[]).legacy,0);
 assert.equal(masterReadiness([{id:'old',section:'bar-1',archived:true}],sections,[]).legacy,1);
 assert.equal(masterReadiness([{id:'new',stockModel:'master-v1'}],sections,[]).legacy,0);
 assert.deepEqual(masterReadiness([], [{id:'old',name:'Bar 1',department:'beverage'}],[]).conflicts,['Bar 1']);
 assert.equal(masterReadiness([],sections,[{status:'open'}]).open,true);
});
