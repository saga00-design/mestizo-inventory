import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preferredRestaurant,catalogueGroups,equipmentTabs,selectedEquipment,equipmentMatches} from '../src/catalogue-display.js';
test('Camden preferred on new device, saved restaurant kept on reload',()=>{
const venues=[{id:'empty',name:'Another restaurant'},{id:'camden',name:'Mestizo Camden'}];
assert.equal(preferredRestaurant(venues),'camden');assert.equal(preferredRestaurant(venues,'empty'),'empty');assert.equal(preferredRestaurant(venues,'missing'),'camden');assert.equal(preferredRestaurant([]),undefined);
});
test('no saved products vanish when a section is absent',()=>{
const items=[{id:'glass',section:'bar'},{id:'plate',section:'kitchen'},{id:'unknown'}];
const groups=catalogueGroups([{id:'bar',name:'Bar'}],items);
assert.deepEqual(groups.flatMap(g=>g.items.map(i=>i.id)),['glass','plate','unknown']);
assert.equal(groups[1].unassigned,true);
assert.equal(catalogueGroups([],items)[0].items.length,3);
assert.equal(catalogueGroups([],items,true)[0].items.length,3);
});

test('equipment tabs split actual sections and count active products only',()=>{const sections=[{id:'k',name:'Kitchen Inventory'},{id:'b',name:'Bar Inventory'}],products=[{id:'1',section:'b'},{id:'2',section:'k'},{id:'3',section:'b',archived:true},{id:'4',section:'missing'}];assert.deepEqual(equipmentTabs(sections,products).map(x=>[x.id,x.count]),[['b',1],['k',1],['__unassigned__',1]]);assert.equal(selectedEquipment(sections,products,''),'b');assert.equal(selectedEquipment(sections,products,'k'),'k');assert.deepEqual(products.filter(p=>!p.archived&&equipmentMatches(p,'k',sections)).map(p=>p.id),['2']);assert.ok(equipmentMatches(products[3],'__unassigned__',sections));assert.equal(selectedEquipment(sections,products,'removed'),'b');});
