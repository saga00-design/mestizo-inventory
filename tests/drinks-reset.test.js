import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drinksResetPlan} from '../src/drinks-reset.js';
test('reset only active records in named drinks locations',()=>{
 const sections=[{id:'bar1',name:'Bar 1'},{id:'bar2',name:'Bar 2'},{id:'bodega',name:'Bodega Esquina'},{id:'food',name:'Food'}];
 const products=[{id:'a',section:'bar1'},{id:'b',section:'bar2'},{id:'c',section:'bodega'},{id:'d',section:'food'},{id:'e',section:'bar1',archived:true},{id:'f',section:'unrelated'}];
 assert.deepEqual(drinksResetPlan(sections,products).map(p=>p.id),['a','b','c']);
});
