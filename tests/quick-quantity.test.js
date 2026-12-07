import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stepQuantity,MAX_STOCK,countStep} from '../src/quick-quantity.js';
test('quick quantity increments, decrements and preserves nonnegative limits',()=>{
 assert.equal(stepQuantity(45,1),46);
 assert.equal(stepQuantity(45,-1),44);
 assert.equal(stepQuantity(0,-1),0);
 assert.equal(stepQuantity(.5,-1),0);
 assert.equal(stepQuantity(1.5,1),2.5);
 assert.equal(stepQuantity(undefined,1),1);
 assert.equal(stepQuantity(undefined,-1),undefined);
 assert.equal(stepQuantity(MAX_STOCK,1),MAX_STOCK);
 assert.throws(()=>stepQuantity(3,2));
 assert.throws(()=>stepQuantity(NaN,1));
 assert.throws(()=>stepQuantity(-1,1));
});

test('counting supports halves, direct decimal quantities, and unknown vs zero',()=>{assert.equal(countStep(10,.5,true),10.5);assert.equal(countStep(10.5,1,true),11.5);assert.equal(countStep(10.5,-.5,true),10);assert.equal(countStep(undefined,.5,true),.5);assert.equal(countStep(undefined,-.5,true),undefined);assert.equal(countStep(.25,-.5,true),0);assert.equal(countStep(0,1),1);assert.equal(countStep(10.1,.5,true),10.6);assert.equal(countStep(MAX_STOCK,.5,true),MAX_STOCK);assert.throws(()=>countStep(10,.5,false));});
