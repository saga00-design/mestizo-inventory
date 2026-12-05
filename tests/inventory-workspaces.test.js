import assert from 'node:assert/strict';
import {test} from 'node:test';
import {isFB,venueId,venueChoices,inventoryFor,venueWorkspace,fbId,starterSections} from '../src/inventory-workspaces.js';
const old={id:'camden',name:'Mestizo Camden'},fb={id:'fb-camden',name:'Mestizo Camden — F&B Stock',venueName:'Mestizo Camden',parentRestaurant:'camden',inventoryType:'fb'};
test('two inventory tabs remain one restaurant, with isolated ledger ids',()=>{
 assert.equal(fbId(old.id),fb.id);
 assert.equal(isFB(old),false);assert.equal(isFB(fb),true);
 assert.equal(venueId(fb),old.id);
 assert.deepEqual(venueChoices([fb,old]),[{id:'camden',name:'Mestizo Camden'}]);
 assert.equal(inventoryFor([old,fb],'camden','equipment'),old);
 assert.equal(inventoryFor([old,fb],'camden','fb'),fb);
 assert.equal(inventoryFor([old],'camden','fb'),undefined);
 assert.equal(venueWorkspace([fb],'camden','equipment'),fb);
 assert.deepEqual(venueChoices([fb]),[{id:'camden',name:'Mestizo Camden'}]);
 assert.deepEqual(starterSections().map(s=>s.id),['food','bar-1','bar-2','bodega-esquina']);
});
