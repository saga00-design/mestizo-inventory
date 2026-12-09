import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import {
  collection, disableNetwork, doc, enableNetwork, getDoc, getDocFromCache, getDocs,
  query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';

const projectId = 'demo-mestizo-inventory';
const restaurant = 'restaurants/camden';
const month = restaurant + '/sessions/2026-12';
const part = id => month + '/sections/' + id;
const product = (section = 'bar', round = 'r', id = 'mezcal') => part(section) + '/rounds/' + round + '/counts/' + id;
let env;
const user = uid => env.authenticatedContext(uid).firestore();
const manager = () => user('manager');
const stamp = uid => ({ updatedAt: serverTimestamp(), updatedBy: uid });

before(async () => {
  env = await initializeTestEnvironment({
    projectId, firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const seed = {
      'admins/admin': { active: true },
      'users/manager/restaurants/camden': { role:'manager' },
      'users/employee/restaurants/camden': { role:'employee' },
      'users/second/restaurants/camden': { role:'employee' },
      'users/other/restaurants/soho': { role:'manager' },
      [restaurant]: { name:'Mestizo Camden' },
      'restaurants/soho': { name:'Soho' },
      [restaurant + '/baselines/mezcal']: { quantity:30 },
      [restaurant + '/products/mezcal']: { name:'Mezcal' },
      [month]: { status:'open', required:['bar','cellar'], approvalCount:0, lastApproved:'' },
      [month + '/baselines/bar']: { quantities:{ mezcal:30 } },
      [restaurant + '/sessions/2026-11']: { status:'finalised', required:['bar'], approvalCount:1, lastApproved:'bar' },
      [restaurant + '/sessions/2026-11/sections/bar']: {
        status:'approved', assignee:'employee', round:'r', productIds:['mezcal'],
      },
      [restaurant + '/sessions/2026-11/sections/bar/rounds/r/counts/mezcal']: { quantity:21 },
      [part('bar')]: {
        name:'Bar', department:'Drinks', status:'notStarted', assignee:'', round:'r', event:'', reason:'',
        items:[{id:'mezcal',name:'Mezcal'}], productIds:['mezcal'],
      },
      [part('cellar')]: {
        name:'Cellar', department:'Drinks', status:'notStarted', assignee:'second', round:'r', event:'', reason:'',
        items:[{id:'mezcal',name:'Mezcal'}], productIds:['mezcal'],
      },
    };
    const batch = writeBatch(db);
    for (const [path, data] of Object.entries(seed)) batch.set(doc(db,path),data);
    await batch.commit();
  });
});

function transition(db, actor, id, patch, options = {}) {
  const section = doc(db,part(id));
  return runTransaction(db, async transaction => {
    const old = (await transaction.get(section)).data();
    if (options.claim && (old.assignee !== '' || old.status !== 'notStarted')) throw new Error('Claimed');
    const event = doc(collection(db,restaurant,'audit'));
    if (options.approve) {
      const current = (await transaction.get(doc(db,month))).data();
      transaction.update(doc(db,month), { lastApproved:id, approvalCount:current.approvalCount + 1, ...stamp(actor) });
    }
    transaction.set(event,{
      kind:'section', session:'2026-12', section:id, status:patch.status, actor, at:serverTimestamp(),
      assignee:patch.assignee ?? old.assignee, round:patch.round ?? old.round, reason:patch.reason ?? old.reason,
    });
    transaction.update(section,{ ...patch, ...stamp(actor), event:event.id });
  });
}
function record(db, actor, quantity, { previousEvent = '', reason = '', section = 'bar', round = 'r', item = 'mezcal' } = {}) {
  const event = doc(collection(db,restaurant,'audit'));
  const batch = writeBatch(db);
  batch.set(event,{ kind:'count', session:'2026-12', section, round, product:item, actor,
    at:serverTimestamp(), quantity, reason, previousEvent });
  batch.set(doc(db,product(section,round,item)), { quantity, reason, event:event.id, previousEvent, ...stamp(actor) });
  return { event:event.id, committed:batch.commit() };
}

test('email/password credentials sign in and incorrect passwords are rejected', async () => {
  const app = initializeApp({ projectId, apiKey:'demo-key' }, 'email-test');
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST, { disableWarnings:true });
  try {
    const email = `employee-${crypto.randomUUID()}@example.test`;
    const password = 'local-test-only';
    const created = await createUserWithEmailAndPassword(auth,email,password);
    const uid = created.user.uid;
    await signOut(auth);
    await assert.rejects(signInWithEmailAndPassword(auth,email,'incorrect'));
    assert.equal((await signInWithEmailAndPassword(auth,email,password)).user.uid,uid);
  } finally {
    await deleteApp(app);
  }
});

test('employees can query available or own sections and cannot get past quantities, catalogue or other locations', async () => {
  const db = user('employee');
  const sections = collection(db,month,'sections');
  await assertFails(getDocs(sections));
  assert.equal((await assertSucceeds(getDocs(query(sections,where('assignee','==',''),where('status','==','notStarted'))))).size,1);
  assert.equal((await assertSucceeds(getDocs(query(sections,where('assignee','==','employee'))))).size,0);
  await assertSucceeds(getDocs(query(collection(db,restaurant,'sessions'),where('status','==','open'))));
  for (const path of [part('cellar'), restaurant + '/baselines/mezcal', restaurant + '/products/mezcal', month + '/baselines/bar',
    restaurant + '/sessions/2026-11/sections/bar/rounds/r/counts/mezcal', 'restaurants/soho']) {
    await assertFails(getDoc(doc(db,path)));
  }
  await assertFails(getDocs(collection(db,restaurant,'audit')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),restaurant)));
  await assertSucceeds(getDoc(doc(manager(),restaurant + '/baselines/mezcal')));
  await assertFails(getDoc(doc(user('other'),restaurant + '/baselines/mezcal')));
});

test('only an administrator can grant roles and an employee cannot promote themself', async () => {
  const member = 'users/employee/restaurants/camden';
  await assertFails(setDoc(doc(user('employee'),member),{ role:'manager' }));
  await assertFails(setDoc(doc(manager(),'users/second/restaurants/camden'),{ role:'manager' }));
  await assertSucceeds(setDoc(doc(user('admin'),member),{ role:'manager' }));
});

test('competing claims have one winner and assigned sections reject other employees', async () => {
  const attempts = await Promise.allSettled(['employee','second'].map(actor => transition(user(actor),actor,'bar',
    { status:'inProgress',assignee:actor }, { claim:true })));
  assert.equal(attempts.filter(attempt => attempt.status === 'fulfilled').length,1);
  const winner = (await getDoc(doc(manager(),part('bar')))).data().assignee;
  const loser = winner === 'employee' ? 'second' : 'employee';
  await assertFails(record(user(loser),loser,4).committed);
  await assertSucceeds(record(user(winner),winner,0).committed);
  assert.equal((await getDoc(doc(user(winner),product()))).data().quantity,0);
  await assertFails(getDoc(doc(user(loser),product())));
});

test('different employees can save simultaneously and a delayed older round cannot overwrite a recount', async () => {
  const employee = user('employee');
  const second = user('second');
  const reviewer = manager();
  await Promise.all([
    transition(employee,'employee','bar',{ status:'inProgress',assignee:'employee' }),
    transition(second,'second','cellar',{ status:'inProgress',assignee:'second' }),
  ]);
  const [bar] = await Promise.all([
    record(employee,'employee',4).committed.then(async () => (await getDoc(doc(employee,product()))).data()),
    record(second,'second',7,{ section:'cellar' }).committed,
  ]);
  assert.equal(bar.quantity,4);
  assert.equal((await getDoc(doc(second,product('cellar')))).data().quantity,7);
  await disableNetwork(employee);
  const pending = record(employee,'employee',5,{ previousEvent:bar.event });
  const rejected = assertFails(pending.committed);
  await transition(reviewer,'manager','bar',{ status:'recount',round:'rr',assignee:'second',reason:'Reassign' });
  await enableNetwork(employee);
  await rejected;
  assert.equal((await getDoc(doc(reviewer,product()))).data().quantity,4);
  assert.equal((await getDoc(doc(second,product('bar','rr')))).exists(),false);
});

test('offline counts persist locally, sync with an event, and reject stale competing edits', async () => {
  const employee = user('employee');
  await transition(employee,'employee','bar',{ status:'inProgress',assignee:'employee' });
  await disableNetwork(employee);
  const pending = record(employee,'employee',0);
  try {
    const queued = await getDocFromCache(doc(employee,product()));
    assert.equal(queued.data().quantity,0);
    assert.equal(queued.metadata.hasPendingWrites,true);
    assert.equal((await getDoc(doc(manager(),product()))).exists(),false);
  } finally {
    await enableNetwork(employee);
  }
  await assertSucceeds(pending.committed);
  await assertFails(record(user('employee'),'employee',5).committed);
  const changed = record(employee,'employee',8,{ previousEvent:pending.event });
  await assertSucceeds(changed.committed);
  assert.equal((await getDoc(doc(manager(),product()))).data().quantity,8);
  const trail = await getDoc(doc(manager(),restaurant,'audit',changed.event));
  assert.equal(trail.data().actor,'employee');
  assert.ok(trail.data().at.toMillis() > 0);
  await assertFails(updateDoc(trail.ref,{ quantity:3 }));
});

test('submission locks counts, manager corrections need a reason, recount hides earlier rounds', async () => {
  const employee = user('employee');
  const reviewer = manager();
  await transition(employee,'employee','bar',{ status:'inProgress',assignee:'employee' });
  const initial = record(employee,'employee',5);
  await initial.committed;
  await assertFails(record(employee,'employee',2,{ item:'not-planned' }).committed);
  await transition(employee,'employee','bar',{ status:'submitted' });
  await assertFails(transition(employee,'employee','bar',{ status:'submitted' }));
  await assertFails(record(employee,'employee',9,{ previousEvent:initial.event }).committed);
  await assertFails(record(reviewer,'manager',9,{ previousEvent:initial.event, reason:'adjust' }).committed);
  await transition(reviewer,'manager','bar',{ status:'underReview' });
  await assertFails(record(reviewer,'manager',9,{ previousEvent:initial.event }).committed);
  const correction = record(reviewer,'manager',9,{ previousEvent:initial.event, reason:'Checked bottle size' });
  await assertSucceeds(correction.committed);
  const trail = (await getDoc(doc(reviewer,restaurant,'audit',correction.event))).data();
  assert.equal(trail.reason,'Checked bottle size');
  assert.equal(trail.actor,'manager');
  await transition(reviewer,'manager','bar',{ status:'recount',round:'rr',assignee:'employee',reason:'Verify shelf' });
  await assertFails(getDoc(doc(employee,product())));
  assert.equal((await assertSucceeds(getDoc(doc(employee,product('bar','rr'))))).exists(),false);
  await assertFails(record(employee,'employee',10,{ previousEvent:correction.event }).committed);
  await assertSucceeds(record(employee,'employee',0,{ round:'rr' }).committed);
});

test('finalisation requires each section approval exactly once and locks the monthly inventory', async () => {
  const employee = user('employee');
  const second = user('second');
  const reviewer = manager();
  const monthly = doc(reviewer,month);
  const finalise = () => {
    const batch = writeBatch(reviewer);
    const event = doc(collection(reviewer,restaurant,'audit'));
    batch.set(event,{ kind:'session', session:'2026-12', status:'finalised', actor:'manager', at:serverTimestamp() });
    batch.update(monthly,{ status:'finalised', event:event.id, ...stamp('manager') });
    return batch.commit();
  };
  await assertFails(finalise());
  await assertFails(updateDoc(monthly,{ approvalCount:2,lastApproved:'bar',...stamp('manager') }));
  await transition(employee,'employee','bar',{ status:'inProgress',assignee:'employee' });
  await transition(employee,'employee','bar',{ status:'submitted' });
  await assertFails(transition(reviewer,'manager','bar',{ status:'approved' },{ approve:true }));
  await transition(reviewer,'manager','bar',{ status:'underReview' });
  await assertFails(transition(reviewer,'manager','bar',{ status:'approved' }));
  await transition(reviewer,'manager','bar',{ status:'approved' },{ approve:true });
  await assertFails(transition(reviewer,'manager','bar',{ status:'approved' },{ approve:true }));
  await assertFails(finalise());
  await transition(second,'second','cellar',{ status:'inProgress',assignee:'second' });
  await transition(second,'second','cellar',{ status:'submitted' });
  await transition(reviewer,'manager','cellar',{ status:'underReview' });
  await transition(reviewer,'manager','cellar',{ status:'approved' },{ approve:true });
  await assertSucceeds(finalise());
  assert.equal((await getDoc(monthly)).data().status,'finalised');
  await assertFails(getDoc(doc(employee,month)));
  await assertFails(record(reviewer,'manager',1,{ reason:'late edit' }).committed);
});

test('session creation validates month, immutable plans and initial state', async () => {
  const db = manager();
  const testMonth = restaurant + '/sessions/2027-01';
  const batch = writeBatch(db);
  const event = doc(collection(db,restaurant,'audit'));
  batch.set(event,{ kind:'session', session:'2027-01', status:'open', actor:'manager', at:serverTimestamp() });
  batch.set(doc(db,testMonth),{
    status:'open', required:['bar'], approvalCount:0,lastApproved:'',event:event.id,...stamp('manager'),
  });
  batch.set(doc(db,testMonth,'sections','bar'),{ name:'Bar',department:'Drinks',items:[{id:'mezcal',name:'Mezcal'}],
    productIds:['mezcal'],status:'notStarted',round:'r',event:'',assignee:'',reason:'',...stamp('manager') });
  await assertSucceeds(batch.commit());
  await assertFails(updateDoc(doc(db,testMonth,'sections','bar'),{ items:[],...stamp('manager') }));
  await assertFails(setDoc(doc(db,restaurant,'sessions','2027-13'),{
    status:'open',required:['bar'],approvalCount:0,lastApproved:'',...stamp('manager'),
  }));
});

test('227-product stock section is permitted; price and baseline snapshot stays manager-only',async()=>{
  const db=manager(), sid='2027-01', root=restaurant+'/sessions/'+sid;
  const ids=Array.from({length:227},(_,i)=>'drink-'+i);
  const event=doc(collection(db,restaurant,'audit'));
  const batch=writeBatch(db);
  batch.set(event,{kind:'session',session:sid,status:'open',actor:'manager',at:serverTimestamp()});
  batch.set(doc(db,root),{status:'open',required:['bar-1'],approvalCount:0,lastApproved:'',event:event.id,...stamp('manager')});
  batch.set(doc(db,root,'sections','bar-1'),{name:'Bar 1',department:'Beverage',items:ids.map(id=>({id,name:id,unit:'stock unit'})),productIds:ids,status:'notStarted',assignee:'',round:'r',reason:'',event:'',...stamp('manager')});
  batch.set(doc(db,root,'baselines','bar-1'),{quantities:Object.fromEntries(ids.map(id=>[id,0])),prices:Object.fromEntries(ids.map(id=>[id,12.5])),suppliers:Object.fromEntries(ids.map(id=>[id,'Test supplier']))});
  await assertSucceeds(batch.commit());
  const privatePath=root+'/baselines/bar-1';
  await assertFails(getDoc(doc(user('employee'),privatePath)));
  const snapshot=(await assertSucceeds(getDoc(doc(db,privatePath)))).data();
  assert.equal(Object.keys(snapshot.prices).length,227);
  const available=(await assertSucceeds(getDoc(doc(user('employee'),root,'sections','bar-1')))).data();
  assert.equal(available.items.length,227);
  assert.equal('prices' in available,false);
  assert.equal('costPrice' in available.items[0],false);
});

test('only venue managers can store par targets and verified GP inputs',async()=>{const par=restaurant+'/parLevels/mezcal',gp=restaurant+'/monthlyGP/2026-12';await assertSucceeds(setDoc(doc(manager(),par),{level:12,unit:'bottle',...stamp('manager')}));await assertFails(setDoc(doc(manager(),par),{level:-1,unit:'bottle',...stamp('manager')}));await assertFails(getDoc(doc(user('employee'),par)));await assertFails(getDoc(doc(user('other'),par)));const values={opening:100,purchases:50,closing:80,sales:300,confirmed:true};await assertSucceeds(setDoc(doc(manager(),gp),{...values,...stamp('manager')}));await assertFails(setDoc(doc(user('employee'),gp),{...values,...stamp('employee')}));await assertFails(setDoc(doc(manager(),gp),{...values,confirmed:false,...stamp('manager')}));});

test('staff report names do not grant access; only admin can set them',async()=>{const path=restaurant+'/staffNames/admin';await assertSucceeds(setDoc(doc(user('admin'),path),{name:'Admin name',...stamp('admin')}));await assertSucceeds(getDoc(doc(manager(),path)));await assertFails(setDoc(doc(manager(),path),{name:'Other',...stamp('manager')}));await assertFails(getDoc(doc(user('employee'),path)));});


test('staff breakage requests stay private and pending until an authorised ledger approval',async()=>{
 const pick=restaurant+'/breakageCatalog/mezcal',request=restaurant+'/breakageRequests/test',ledger=restaurant+'/stockLedger/breakage-test',employee=user('employee'),mgr=manager();
 const fields={productId:'mezcal',masterId:'',section:'bar',location:'Bar',name:'Mezcal',unit:'each',category:'glass',barcode:'',photo:''};
 await assertFails(setDoc(doc(employee,pick),fields));
 await assertFails(setDoc(doc(mgr,pick),{...fields,quantity:20}));
 await assertSucceeds(setDoc(doc(mgr,pick),fields));
 await assertSucceeds(getDoc(doc(employee,pick)));
 await assertFails(getDoc(doc(user('other'),pick)));
 const pending={productId:'mezcal',masterId:'',section:'bar',name:'Mezcal',unit:'each',quantity:2,reason:'washing',note:'',date:'2026-12-09',month:'2026-12',evidence:'',status:'pending',...stamp('employee')};
 await assertFails(setDoc(doc(employee,request),{...pending,status:'approved'}));
 await assertFails(setDoc(doc(employee,request),{...pending,name:'Wrong'}));
 await assertSucceeds(setDoc(doc(employee,request),pending));
 await assertSucceeds(getDoc(doc(employee,request)));
 await assertFails(getDoc(doc(user('second'),request)));
 await assertFails(getDoc(doc(employee,restaurant+'/products/mezcal')));
 const review={status:'approved',reviewedAt:serverTimestamp(),reviewedBy:'manager'};
 await assertFails(updateDoc(doc(employee,request),review));
 await assertFails(updateDoc(doc(mgr,request),review));
 const line={productId:'mezcal',masterId:'',section:'bar',name:'Mezcal',unit:'each',quantity:2,recordedBy:'employee',breakageReason:'washing'};
 const fieldsLedger={kind:'breakage',date:'2026-12-09',month:'2026-12',supplier:'',invoiceNumber:'',note:'',lines:[line],net:0,...stamp('manager')};
 await assertFails(setDoc(doc(employee,ledger),{...fieldsLedger,...stamp('employee')}));
 const batch=writeBatch(mgr);batch.set(doc(mgr,ledger),fieldsLedger);batch.update(doc(mgr,request),review);await assertSucceeds(batch.commit());
 await assertFails(updateDoc(doc(mgr,request),{status:'rejected',reviewedAt:serverTimestamp(),reviewedBy:'manager'}));
});
