import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preferredRestaurant,catalogueGroups} from '../src/catalogue-display.js';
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
