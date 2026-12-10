import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stockRows,barTotals,reportSelection} from '../src/unified-report.js';
const locations=['bar-1','bar-2','bodega-esquina'];
const products=locations.map(id=>({id,masterId:'glass',name:'Glass',unit:'each'}));
const report={rows:locations.map((id,i)=>({id,sectionId:id,name:'Glass',unit:'each',current:[8,12,0][i]})),pars:locations.map(id=>({id,unit:'each',level:10})),replenishment:[]};
test('bar total preserves local shortages and zero counts',()=>{const [row]=barTotals(stockRows(report,products));assert.equal(row.target,30);assert.equal(row.actual,20);assert.equal(row.targetDifference,-10);assert.equal(row.toBuy,12);});
test('unknown count leaves total and shortage unknown',()=>{const r={...report,rows:report.rows.map((p,i)=>i===2?{...p,current:undefined}:p)};const [row]=barTotals(stockRows(r,products));assert.equal(row.actual,undefined);assert.equal(row.toBuy,undefined);});
test('selection and spot observation',()=>{const r={...report,replenishment:[{id:'bar-1',quantity:9,date:'2026-12-10',source:'spot'}]};const {rows}=reportSelection({report:r,products,reportSection:'bar-1'});assert.equal(rows.length,1);assert.equal(rows[0].actual,9);assert.equal(rows[0].current,8);assert.equal(rows[0].toBuy,1);});

import {reportLocations,reportProgressRows} from '../src/unified-report.js';
test('historical combined bar excludes kitchen and unplanned split rows',()=>{const rows=[{id:'old',sectionId:'oldbar',section:'Bar Inventory',current:15,unit:'each'},{id:'k',sectionId:'kitchen',section:'Kitchen Inventory',current:20},{id:'new',sectionId:'bar-1',section:'Bar 1',missing:true}];assert.deepEqual(reportLocations(rows).map(x=>x.id),['kitchen','__bar_total__']);assert.deepEqual(reportProgressRows(rows,'__bar_total__').map(x=>x.id),['old']);assert.equal(reportSelection({report:{rows},products:[],reportSection:'__bar_total__'}).rows[0].actual,15);});

test('configured targets add even when third location has no target',()=>{const r={...report,pars:locations.slice(0,2).map(id=>({id,unit:'each',level:2}))};const [row]=barTotals(stockRows(r,products));assert.equal(row.target,4);assert.equal(row.targetIncomplete,true);assert.equal(row.toBuy,undefined);});
test('explicit zero target is included in complete total',()=>{const r={...report,pars:locations.map((id,i)=>({id,unit:'each',level:i===2?0:2}))};const [row]=barTotals(stockRows(r,products));assert.equal(row.target,4);assert.equal(row.targetIncomplete,false);});
test('historical bar uses current configured targets by master identity',()=>{const ps=products.map(p=>({...p,masterId:'old'}));const r={...report,rows:[...report.rows,{id:'old',sectionId:'oldbar',section:'Bar Inventory',unit:'each',current:5}],pars:locations.map((id,i)=>({id,unit:'each',level:i===2?0:2}))};const [row]=reportSelection({report:r,products:ps,reportSection:'__bar_total__'}).rows;assert.equal(row.target,4);assert.equal(row.actual,5);});
