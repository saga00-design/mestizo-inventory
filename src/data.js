import { initializeApp } from 'firebase/app';
import { fbId, isFB, starterSections } from './inventory-workspaces.js';
import { drinkSections } from './fb-stock.js';
import { duplicatePlan, fingerprint } from './duplicate-stock.js';
import { drinksLocation, drinksResetPlan } from './drinks-reset.js';
import { isMaster, masterMode, masterKey, masterEdit, masterLocations, masterReadiness, projectStock } from './master-stock.js';
import { stepQuantity } from './quick-quantity.js';
import { validMonth } from './stock-ledger.js';
import { checkMappings, lookupSupplierCode } from './supplier-codes.js';
import {breakageCatalog,breakageLedger} from './breakage.js';
import { equipmentMode,migrationPlan,barIds } from './equipment-locations.js';
import {
  connectAuthEmulator, getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut,
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  connectFirestoreEmulator, collection, doc, getDoc, getDocFromCache, getDocFromServer, getDocs, getDocsFromCache, getDocsFromServer, onSnapshot,
  query, where, runTransaction, serverTimestamp, setDoc, writeBatch, waitForPendingWrites,
  clearIndexedDbPersistence, terminate,
} from 'firebase/firestore';

const env = import.meta.env;
const emulator = env.VITE_USE_EMULATORS === 'true';
const config = {
  apiKey: emulator ? 'demo-key' : env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'mestizo-inventory.firebaseapp.com',
  projectId: emulator ? 'demo-mestizo-inventory' : env.VITE_FIREBASE_PROJECT_ID || 'mestizo-inventory',
  appId: env.VITE_FIREBASE_APP_ID,
};
export const configured = Boolean(config.apiKey && (emulator || config.appId));
const app = configured ? initializeApp(config) : null;
const auth = app ? getAuth(app) : null;
const db = app ? initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
}) : null;
if (emulator) {
  const host = location.hostname;
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8089);
}

export const observeUser = callback => onAuthStateChanged(auth, callback);
export const login = (email, password) => signInWithEmailAndPassword(auth, email, password);
export async function logout() {
  if (!navigator.onLine) throw new Error('onlineRequired');
  await waitForPendingWrites(db);
  await signOut(auth);
  await terminate(db);
  try {
    await clearIndexedDbPersistence(db);
  } finally {
    location.reload();
  }
}
const actor = () => auth.currentUser.uid;
const stamp = () => ({ updatedAt: serverTimestamp(), updatedBy: actor() });
const restaurant = (rid, ...parts) => ['restaurants', rid, ...parts];
const session = (rid, month, ...parts) => restaurant(rid, 'sessions', month, ...parts);
const section = (rid, month, id, ...parts) => session(rid, month, 'sections', id, ...parts);
const count = (rid, month, id, round, ...parts) => section(rid, month, id, 'rounds', round, 'counts', ...parts);
const ref = path => doc(db, ...path);
const group = path => collection(db, ...path);
const unpack = snapshot => ({ ...snapshot.data(), id: snapshot.id });
async function read(path, ...constraints) {
  return (await getDocs(query(group(path), ...constraints))).docs.map(unpack);
}
function watch(path, constraints, callback, error) {
  return onSnapshot(query(group(path), ...constraints), { includeMetadataChanges: true },
    snapshot => callback(snapshot.docs.map(unpack), snapshot.metadata.hasPendingWrites), error);
}
function audit(rid, writer, entry) {
  const event = doc(group(restaurant(rid, 'audit')));
  writer.set(event, { ...entry, actor: actor(), at: serverTimestamp() });
  return event.id;
}

export async function loadProfile(user) {
  const offline = !navigator.onLine;
  const get = offline ? getDocFromCache : getDocFromServer;
  const list = offline ? getDocsFromCache : getDocsFromServer;
  const optional = path => get(ref(path)).catch(error => {
    if (offline && error.code === 'unavailable') return null;
    throw error;
  });
  const [administrator, preference, memberships] = await Promise.all([
    optional(['admins', user.uid]), optional(['users', user.uid]), list(group(['users', user.uid, 'restaurants'])),
  ]);
  const admin = administrator?.exists() === true;
  const restaurants = admin ? (await list(group(['restaurants']))).docs.map(unpack)
    : await Promise.all(memberships.docs.map(async membership => ({
      ...unpack(await get(ref(restaurant(membership.id)))), role: membership.data().role,
    })));
  return { admin, language: preference?.data()?.language, restaurants };
}
export const saveLanguage = language => setDoc(ref(['users', actor()]), { language });
export const listRestaurant = (rid, name) => read(restaurant(rid, name));
export async function listRestaurantConfirmed(rid,name){
  const read = navigator.onLine ? getDocsFromServer : getDocsFromCache;
  return (await read(group(restaurant(rid,name)))).docs.map(unpack);
}
export const listSessionSections = (rid, month) => read(session(rid, month, 'sections'));
export const listSessionValuation = (rid, month) => read(session(rid,month,'baselines'));
export const getCountsConfirmed=(rid,month,id,round)=>getDocsFromServer(group(count(rid,month,id,round))).then(s=>s.docs.map(unpack));
export const listLedger=(rid,month)=>getDocsFromServer(query(group(restaurant(rid,'stockLedger')),where('month','==',month))).then(s=>s.docs.map(unpack));
export const listParLevels=rid=>getDocsFromServer(group(restaurant(rid,'parLevels'))).then(s=>s.docs.map(unpack));
export const listLedgerRange=(rid,start,end)=>getDocsFromServer(query(group(restaurant(rid,'stockLedger')),where('month','>=',start),where('month','<',end))).then(s=>s.docs.map(unpack));
export const readMonthlyGP=(rid,month)=>getDocFromServer(ref(restaurant(rid,'monthlyGP',month))).then(s=>s.exists()?s.data():null);
export async function saveParLevel(rid,id,level,unit){
 if(typeof level!=='number'||!Number.isFinite(level)||level<0||level>1000000||!unit)throw Error('analysisInvalid');
 await setDoc(ref(restaurant(rid,'parLevels',id)),{level,unit,...stamp()});
}
export async function saveMonthlyGP(rid,month,fields){
 if(!validMonth(month))throw Error('analysisInvalid');
 await setDoc(ref(restaurant(rid,'monthlyGP',month)),{...fields,...stamp()});
}

// Dedicated staff-facing catalogue contains no quantity, prices or private stock metadata.
export async function publishBreakageCatalog(rid){
 const [products,sections,baselines,existing]=await Promise.all(['products','sections','baselines','breakageCatalog'].map(n=>listRestaurantConfirmed(rid,n)));
 const rows=breakageCatalog(projectStock(products,baselines,sections).products,sections);
 const old=new Map(existing.map(({id,...fields})=>[id,fields])),ids=new Set(rows.map(r=>r.id));
 const equal=(a,b)=>a&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>a[k]===b[k]);
 const changes=rows.filter(r=>!equal(old.get(r.id),r.fields)).map(r=>({id:r.id,fields:r.fields}));
 for(const id of old.keys())if(!ids.has(id))changes.push({id});
 for(let i=0;i<changes.length;i+=100){const batch=writeBatch(db);for(const r of changes.slice(i,i+100)){const target=ref(restaurant(rid,'breakageCatalog',r.id));if(r.fields)batch.set(target,r.fields);else batch.delete(target);}await batch.commit();}
 return rows.length;
}
export const listBreakageCatalog=rid=>getDocsFromServer(group(restaurant(rid,'breakageCatalog'))).then(s=>s.docs.map(unpack));
export const listBreakageRequests=(rid,manage)=>getDocsFromServer(manage?group(restaurant(rid,'breakageRequests')):query(group(restaurant(rid,'breakageRequests')),where('updatedBy','==',actor()))).then(s=>s.docs.map(unpack));
export async function submitBreakage(rid,id,fields){await setDoc(ref(restaurant(rid,'breakageRequests',id)),{...fields,...stamp()});}
export async function reviewBreakage(rid,id,approve){
 await runTransaction(db,async tx=>{
  const target=ref(restaurant(rid,'breakageRequests',id)),request=(await tx.get(target)).data();
  if(!request||request.status!=='pending')throw Error('breakageInvalid');
  if(approve){
   const month=await tx.get(ref(session(rid,request.month))),ledger=ref(restaurant(rid,'stockLedger','breakage-'+id)),existing=await tx.get(ledger),itemDoc=await tx.get(ref(restaurant(rid,'products',request.masterId||request.productId)));
   if(month.data()?.status==='finalised')throw Error('ledgerClosed');
   if(existing.exists()||!itemDoc.exists())throw Error('breakageInvalid');
   const raw={...itemDoc.data(),id:itemDoc.id},product=request.masterId?(isMaster(raw)&&masterLocations.some(x=>x.id===request.section)&&request.productId===request.section+'~'+raw.id?{...raw,...raw.locations?.[request.section],id:request.productId,masterId:raw.id,section:request.section}:null):(!isMaster(raw)?raw:null);
   const fields=breakageLedger(request,product);
   tx.set(ledger,{...fields,...stamp()});audit(rid,tx,{kind:'catalogue',target:id,operation:'approveBreakage',session:request.month});
  }else audit(rid,tx,{kind:'catalogue',target:id,operation:'rejectBreakage',session:request.month});
  tx.update(target,{status:approve?'approved':'rejected',reviewedBy:actor(),reviewedAt:serverTimestamp()});
 });
}
export async function saveLedger(rid,id,fields){
 if(!validMonth(fields.month)||fields.date.slice(0,7)!==fields.month)throw Error('ledgerInvalid');
 await runTransaction(db,async tx=>{
 const root=await tx.get(ref(restaurant(rid))),monthly=await tx.get(ref(session(rid,fields.month))),target=ref(restaurant(rid,'stockLedger',id)),old=await tx.get(target);
 if(!root.exists())throw Error('permission');
 if(fields.kind!=='spot'&&monthly.data()?.status==='finalised')throw Error('ledgerClosed');
 if(old.exists())throw Error('invoiceDuplicate');
 const keys=[...new Set(fields.lines.map(l=>l.masterId||l.productId))],docs=await Promise.all(keys.map(k=>tx.get(ref(restaurant(rid,'products',k))))),items=new Map(docs.map(s=>[s.id,s.data()]));
 for(const l of fields.lines){const item=items.get(l.masterId||l.productId);if(!item||item.archived||item.unit!==l.unit||item.name!==l.name)throw Error('ledgerInvalid');if(l.masterId){if(!isMaster(item)||!masterLocations.some(s=>s.id===l.section)||l.productId!==l.section+'~'+l.masterId)throw Error('ledgerInvalid');}else if(isMaster(item)||item.section!==l.section)throw Error('ledgerInvalid');if(l.supplierCode){const matches=lookupSupplierCode([{...item,id:l.productId,masterId:l.masterId,section:l.section}],fields.supplier,l.supplierCode,l.section);if(matches.length!==1||(l.packSize!==1&&matches[0].mapping.packSize!==l.packSize))throw Error('supplierCodeInvalid');}}
 tx.set(target,{...fields,...stamp()});audit(rid,tx,{kind:'catalogue',target:id,operation:'stockLedger',session:fields.month,reason:fields.kind});
 });
}

export const watchSessions = (rid, manage, callback, error) =>
  watch(restaurant(rid, 'sessions'), manage ? [] : [where('status', '==', 'open')], callback, error);
export function watchSections(rid, month, manage, callback, error) {
  const path = session(rid, month, 'sections');
  if (manage) return watch(path, [], callback, error);
  let mine = [], available = [];
  const emit = () => callback([...new Map([...mine, ...available].map(item => [item.id, item])).values()]);
  const stopMine = watch(path, [where('assignee', '==', actor())], rows => { mine = rows; emit(); }, error);
  const stopAvailable = watch(path, [where('assignee', '==', ''), where('status', '==', 'notStarted')],
    rows => { available = rows; emit(); }, error);
  return () => { stopMine(); stopAvailable(); };
}
export function watchSection(rid, month, id, callback, error) {
  return onSnapshot(ref(section(rid, month, id)), snapshot => callback(snapshot.exists() ? unpack(snapshot) : null), error);
}
export const watchCounts = (rid, month, id, round, callback, error) =>
  watch(count(rid, month, id, round), [], callback, error);
export const getCounts = (rid, month, id, round) => read(count(rid, month, id, round));

export function newId() { return crypto.randomUUID(); }
export function saveRestaurant(rid, name) {
  const batch = writeBatch(db);
  batch.set(ref(restaurant(rid)), { name, ...stamp() }, {merge:true});
  audit(rid, batch, { kind: 'configuration', entity: 'restaurant', target: rid });
  return batch.commit();
}
// Only an administrator can create a separate F&B workspace under existing rules.
 // Existing equipment data is never copied, moved, or overwritten.
export async function createFBWorkspace(parent){
  const rid=fbId(parent);
  await runTransaction(db,async tx=>{
    const base=await tx.get(ref(restaurant(parent)));
    const existing=await tx.get(ref(restaurant(rid)));
    if(!base.exists()||isFB(base.data()))throw new Error('inventoryAccess');
    if(existing.exists()){
      if(!isFB(existing.data())||existing.data().parentRestaurant!==parent)throw new Error('inventoryConflict');
      return;
    }
    const name=base.data().name;
    tx.set(ref(restaurant(rid)),{name:name+' — F&B Stock',venueName:name,inventoryType:'fb',stockModel:'master-v1',parentRestaurant:parent,...stamp()});
    for(const id of ['food','beverage'])tx.set(ref(restaurant(rid,'departments',id)),{name:id==='food'?'Food':'Beverage',archived:false,...stamp()});
    for(const part of starterSections()){
      tx.set(ref(restaurant(rid,'sections',part.id)),{name:part.name,department:part.department,archived:false,...stamp()});
    }
    audit(rid,tx,{kind:'configuration',entity:'restaurant',target:rid,operation:'createFB'});
  });
  return rid;
}
// Create only missing locations, and never modify the equipment workspace.
export async function ensureDrinkSections(rid){
 const venue=await getDocFromServer(ref(restaurant(rid)));
 if(!isFB(venue.data()))throw new Error('inventoryAccess');
 const [parts,depts]=await Promise.all([listRestaurantConfirmed(rid,'sections'),listRestaurantConfirmed(rid,'departments')]);
 const batch=writeBatch(db);let changed=false;
 if(!depts.some(d=>d.id==='beverage')){
   batch.set(ref(restaurant(rid,'departments','beverage')),{name:'Beverage',archived:false,...stamp()});changed=true;
 }
 for(const part of drinkSections){
   if(parts.some(s=>!s.archived&&s.name.trim().toLowerCase()===part.name.toLowerCase()))continue;
   if(parts.some(s=>s.id===part.id))throw new Error('inventoryConflict');
   batch.set(ref(restaurant(rid,'sections',part.id)),{name:part.name,department:part.department,archived:false,...stamp()});changed=true;
 }
 if(changed){audit(rid,batch,{kind:'configuration',entity:'sections',target:'drinks'});await batch.commit();}
 return (await listRestaurantConfirmed(rid,'sections')).filter(s=>!s.archived);
}
export async function saveStaffName(rid,uid,name){
 if(!uid||uid.includes('/')||uid.length>128||!name.trim()||name.length>80)throw Error('analysisInvalid');
 const batch=writeBatch(db);
 batch.set(ref(restaurant(rid,'staffNames',uid)),{name:name.trim(),...stamp()});
 audit(rid,batch,{kind:'configuration',entity:'staffName',target:uid});
 await batch.commit();
}
export function saveStaff(rid, uid, name, role) {
  const batch = writeBatch(db);
  const membership = ref(['users', uid, 'restaurants', rid]);
  const staff = ref(restaurant(rid, 'staff', uid));
  if (role) {
    batch.set(membership, { role });
    batch.set(staff, { name, role });
    batch.set(ref(restaurant(rid,'staffNames',uid)),{name,...stamp()});
  } else {
    batch.delete(membership);
    batch.delete(staff);
  }
  audit(rid, batch, { kind: 'membership', target: uid, role });
  return batch.commit();
}
export function saveConfig(rid, groupName, id, fields) {
  const batch = writeBatch(db);
  batch.set(ref(restaurant(rid, groupName, id)), { ...fields, ...stamp() });
  audit(rid, batch, { kind: 'configuration', entity: groupName, target: id });
  return batch.commit();
}
export async function saveProduct(rid, id, fields, baseline) {
  if(fields.supplierCodes?.length)checkMappings(await listRestaurantConfirmed(rid,'products'),id,fields.supplierCodes);
  return runTransaction(db,async tx=>{
    const root=await tx.get(ref(restaurant(rid))),target=ref(restaurant(rid,'products',id)),old=await tx.get(target);
    if(equipmentMode(root.data())){const part=await tx.get(ref(restaurant(rid,'sections',fields.section)));if(isMaster(old.data())||barIds.includes(fields.section)||!part.exists()||part.data().archived)throw Error('equipmentMasterImport');}
    tx.set(target,{...fields,...stamp()});
    if(baseline!==undefined)tx.set(ref(restaurant(rid,'baselines',id)),{quantity:baseline,...stamp()});
    audit(rid,tx,{kind:'catalogue',target:id});
  });
}
// Read the latest server value inside a transaction so simultaneous clicks
// from different devices cannot overwrite each other's adjustments.
export async function adjustCatalogueQuantity(rid,item,delta){
 if(!navigator.onLine)throw new Error('onlineRequired');
 return runTransaction(db,async tx=>{
   const productId=item.masterId||item.id;
   const target=ref(restaurant(rid,'products',productId));
   const snapshot=await tx.get(target), product=snapshot.data();
   if(!product||product.archived)throw new Error('permission');
   let before, next;
   if(item.masterId){
     const venue=await tx.get(ref(restaurant(rid)));
     if(!masterMode(venue.data())||!isMaster(product)||!masterLocations.some(loc=>loc.id===item.section))throw new Error('permission');
     before=product.locations?.[item.section]?.quantity;
     next=stepQuantity(before,delta);
     if(next!==before)tx.update(target,{['locations.'+item.section+'.quantity']:next,...stamp()});
   }else{
     if(isMaster(product)||product.section!==item.section)throw new Error('permission');
     const baseline=ref(restaurant(rid,'baselines',productId));
     before=(await tx.get(baseline)).data()?.quantity;
     next=stepQuantity(before,delta);
     if(next!==before)tx.set(baseline,{quantity:next,...stamp()},{merge:true});
   }
   if(next!==before)audit(rid,tx,{kind:'catalogue',target:productId,section:item.section,operation:'adjustQuantity',previousQuantity:before??null,quantity:next,delta});
   return next;
 });
}
// Called only by the explicit global-administrator Camden replacement action.
export async function removeCamdenCatalogue(rid, entries) {
  const groups = ['products','baselines','sections','departments'];
  for (let start=0;start<entries.length;start+=100) {
    const batch=writeBatch(db);
    for (const [group,id] of entries.slice(start,start+100)) {
      if (!groups.includes(group)) throw new Error('permission');
      batch.delete(ref(restaurant(rid,group,id)));
      audit(rid,batch,{kind:group==='products'||group==='baselines'?'catalogue':'configuration',entity:group,target:id,operation:'removedByCamdenImport'});
    }
    await batch.commit();
  }
}
export async function importProducts(rid, rows, progress=()=>{}, shouldStop=()=>false, onlyMissing=false) {
  for(let i=0;i<rows.length;i+=20){
    if(shouldStop())throw new Error('importCancelled');
    const slice=rows.slice(i,i+20);
    const write=(batch,row)=>{
      batch.set(ref(restaurant(rid,'products',row.id)),{...row.fields,...stamp()});
      if(row.baseline!==undefined)batch.set(ref(restaurant(rid,'baselines',row.id)),{quantity:row.baseline,...stamp()});
      audit(rid,batch,{kind:'catalogue',target:row.id});
    };
    if(onlyMissing){
      await runTransaction(db,async tx=>{
        const existing=await Promise.all(slice.map(row=>tx.get(ref(restaurant(rid,'products',row.id)))));
        slice.forEach((row,index)=>{if(!existing[index].exists())write(tx,row);});
      });
    }else{
      await runTransaction(db,async tx=>{
        const root=await tx.get(ref(restaurant(rid)));
        if(equipmentMode(root.data())){const existing=await Promise.all(slice.map(row=>tx.get(ref(restaurant(rid,'products',row.id))))),parts=await Promise.all([...new Set(slice.map(row=>row.fields.section))].map(id=>tx.get(ref(restaurant(rid,'sections',id)))));if(existing.some(s=>isMaster(s.data()))||slice.some(r=>barIds.includes(r.fields.section))||parts.some(s=>!s.exists()||s.data().archived))throw Error('equipmentMasterImport');}
        for(const row of slice)write(tx,row);
      });
    }
    progress(Math.min(i+20,rows.length),rows.length);
  }
}

// Read-only preview, and transactionally recheck each pair before reversible archival.
export async function previewDuplicateStock(rid){
 const venue=await getDocFromServer(ref(restaurant(rid)));
 if(!isFB(venue.data()))throw new Error('inventoryAccess');
 const [products,baselines,sessions]=await Promise.all(['products','baselines','sessions'].map(name=>listRestaurantConfirmed(rid,name)));
 if(sessions.some(s=>s.status==='open'))throw new Error('duplicateOpenSession');
 return duplicatePlan(products,new Map(baselines.map(b=>[b.id,b.quantity])));
}
export async function archiveDuplicateStock(rid,plan,onProgress=()=>{},shouldStop=()=>false){
 let archived=0,changed=0;
 for(let i=0;i<plan.length;i+=8){
   if(shouldStop())throw new Error('importCancelled');
   const slice=plan.slice(i,i+8);
   const outcome=await runTransaction(db,async tx=>{
     const venue=await tx.get(ref(restaurant(rid)));
     if(!isFB(venue.data()))throw new Error('inventoryAccess');
     const reads=await Promise.all(slice.map(async pair=>({
       pair,docs:await Promise.all([pair.keep,pair.remove].flatMap(id=>[
         tx.get(ref(restaurant(rid,'products',id))),tx.get(ref(restaurant(rid,'baselines',id)))
       ]))
     })));
     let ok=0,skip=0;
     for(const {pair,docs} of reads){
       const [a,aq,b,bq]=docs;
       if(!a.exists()||!b.exists()||a.data().archived||b.data().archived||
         fingerprint(a.data(),aq.data()?.quantity)!==pair.signature||fingerprint(b.data(),bq.data()?.quantity)!==pair.signature){skip++;continue;}
       tx.update(b.ref,{archived:true,duplicateOf:pair.keep,...stamp()});
       audit(rid,tx,{kind:'catalogue',target:pair.remove,operation:'archiveDuplicate',kept:pair.keep});ok++;
     }
     return {ok,skip};
   });
   archived+=outcome.ok;changed+=outcome.skip;onProgress(archived,changed,Math.min(i+8,plan.length),plan.length);
 }
 return {archived,changed};
}
async function verifyDrinksReset(rid){
 const [venue,admin]=await Promise.all([getDocFromServer(ref(restaurant(rid))),getDocFromServer(ref(['admins',actor()]))]);
 if(!admin.exists()||!isFB(venue.data()))throw new Error('permission');
 const sessions=await listRestaurantConfirmed(rid,'sessions');
 if(sessions.some(s=>s.status==='open'))throw new Error('duplicateOpenSession');
}
export async function previewDrinksReset(rid){
 await verifyDrinksReset(rid);
 const [sections,products,baselines]=await Promise.all(['sections','products','baselines'].map(name=>listRestaurantConfirmed(rid,name)));
 const quantities=new Map(baselines.map(b=>[b.id,b.quantity]));
 const active=drinksResetPlan(sections,products);
 const plan=active.map(row=>({id:row.id,section:row.section,signature:fingerprint(row,quantities.get(row.id)),updatedAt:row.updatedAt??null}));
 const drinkIds=new Set(products.filter(p=>sections.some(s=>s.id===p.section&&drinksLocation(s))).map(p=>p.id));
 const backup={schema:'mestizo-drinks-reset-v1',restaurant:rid,exportedAt:new Date().toISOString(),sections:sections.filter(drinksLocation),products:products.filter(p=>drinkIds.has(p.id)),baselines:baselines.filter(b=>drinkIds.has(b.id))};
 return {plan,backup};
}
export async function resetDrinksCatalogue(rid,plan,progress=()=>{},shouldStop=()=>false){
 await verifyDrinksReset(rid);
 let archived=0,skipped=0;
 for(let i=0;i<plan.length;i+=20){
   if(shouldStop())throw new Error('importCancelled');
   const slice=plan.slice(i,i+20);
   const result=await runTransaction(db,async tx=>{
     const [venue,admin]=await Promise.all([tx.get(ref(restaurant(rid))),tx.get(ref(['admins',actor()]))]);
     if(!admin.exists()||!isFB(venue.data()))throw new Error('permission');
     const ids=[...new Set(slice.map(row=>row.section))];
     const sections=await Promise.all(ids.map(id=>tx.get(ref(restaurant(rid,'sections',id)))));
     const allowed=new Set(sections.filter(s=>s.exists()&&drinksLocation(s.data())).map(s=>s.id));
     const docs=await Promise.all(slice.map(async row=>({row,p:await tx.get(ref(restaurant(rid,'products',row.id))),b:await tx.get(ref(restaurant(rid,'baselines',row.id)))})));
     let ok=0,skip=0;
     for(const {row,p,b} of docs){
       const item=p.data();
       if(!item||item.archived||item.section!==row.section||!allowed.has(item.section)||fingerprint(item,b.data()?.quantity)!==row.signature){skip++;continue;}
       tx.update(p.ref,{archived:true,resetArchived:true,...stamp()});
       audit(rid,tx,{kind:'catalogue',target:row.id,operation:'resetDrinks'});ok++;
     }
     return {ok,skip};
   });
   archived+=result.ok;skipped+=result.skip;progress(archived,skipped,Math.min(i+20,plan.length),plan.length);
 }
 return {archived,skipped};
}
// The clean master catalogue stores exactly one document per drink.
// Upgrade only a compatible F&B workspace. No record is deleted or replaced.
export async function prepareMasterWorkspace(rid){
 if(!navigator.onLine)throw new Error('onlineRequired');
 const venue=await getDocFromServer(ref(restaurant(rid)));
 if(!isFB(venue.data()))throw new Error('inventoryAccess');
 const [products,sections,sessions]=await Promise.all(['products','sections','sessions'].map(group=>listRestaurantConfirmed(rid,group)));
 const check=masterReadiness(products,sections,sessions);
 if(check.open)throw new Error('duplicateOpenSession');
 if(check.legacy)throw new Error('masterLegacyRecords: '+check.legacy);
 if(check.conflicts.length)throw new Error('masterSectionConflict: '+check.conflicts.join(', '));
 if(!masterMode(venue.data())){
   await runTransaction(db,async tx=>{
     const root=ref(restaurant(rid));
     const [current,admin]=await Promise.all([tx.get(root),tx.get(ref(['admins',actor()]))]);
     if(!isFB(current.data())||!admin.exists())throw new Error('masterUpgradeAdmin');
     if(!masterMode(current.data())){
       tx.update(root,{stockModel:'master-v1',...stamp()});
       audit(rid,tx,{kind:'configuration',entity:'restaurant',target:rid,operation:'enableMasterStock'});
     }
   });
 }
 await ensureDrinkSections(rid);
 const confirmed=await listRestaurantConfirmed(rid,'sections');
 if(!masterLocations.every(loc=>confirmed.some(s=>s.id===loc.id&&!s.archived&&s.department==='beverage')))throw new Error('masterSectionConflict');
 return {products:products.filter(isMaster).length};
}
async function verifyMaster(rid){
 const venue=await getDocFromServer(ref(restaurant(rid)));
 if(!isFB(venue.data())||!masterMode(venue.data()))throw new Error('masterWorkspaceRequired');
 const sessions=await listRestaurantConfirmed(rid,'sessions');
 if(sessions.some(s=>s.status==='open'))throw new Error('duplicateOpenSession');
}
export async function importMasterProducts(rid,rows,progress=()=>{},shouldStop=()=>false){
 await verifyMaster(rid);
 const existing=await listRestaurantConfirmed(rid,'products');
 const readiness=masterReadiness(existing,await listRestaurantConfirmed(rid,'sections'),[]);
 if(readiness.legacy)throw new Error('masterLegacyRecords: '+readiness.legacy);
 if(readiness.conflicts.length)throw new Error('masterSectionConflict: '+readiness.conflicts.join(', '));
 const byName=new Set(existing.filter(isMaster).map(p=>masterKey(p.name)));
 let added=0,skipped=0;
 for(let i=0;i<rows.length;i+=20){
   if(shouldStop())throw new Error('importCancelled');
   const slice=rows.slice(i,i+20);
   const result=await runTransaction(db,async tx=>{
     const venue=await tx.get(ref(restaurant(rid)));
     if(!masterMode(venue.data()))throw new Error('masterWorkspaceRequired');
     const docs=await Promise.all(slice.map(row=>tx.get(ref(restaurant(rid,'products',row.id)))));
     let count=0;
     slice.forEach((row,j)=>{
       if(docs[j].exists()||byName.has(masterKey(row.fields.name)))return;
       tx.set(docs[j].ref,{...row.fields,...stamp()});
       audit(rid,tx,{kind:'catalogue',target:row.id,operation:'importMasterDrink'});count++;
     });
     return count;
   });
   added+=result;skipped+=slice.length-result;
   progress(added,skipped,Math.min(i+20,rows.length),rows.length);
 }
 return {added,skipped};
}
export async function migrateEquipmentLocations(rid){
 if(!navigator.onLine)throw Error('onlineRequired');
 const [products,sections,baselines,sessions,requests]=await Promise.all(['products','sections','baselines','sessions','breakageRequests'].map(x=>listRestaurantConfirmed(rid,x)));
 if(requests.some(r=>r.status==='pending'))throw Error('equipmentPendingBreakage');
 if(sessions.some(s=>s.status==='open'))throw Error('equipmentOpenSession');
 const plan=migrationPlan(products,sections,baselines);
 await runTransaction(db,async tx=>{
  const root=ref(restaurant(rid)),venue=await tx.get(root);if(!venue.exists()||isFB(venue.data())||equipmentMode(venue.data()))throw Error('equipmentLocationConflict');
  const refs=[ref(restaurant(rid,'sections',plan.old.id)),...plan.sections.map(s=>ref(restaurant(rid,'sections',s.id))),...plan.converted.map(p=>ref(restaurant(rid,'products',p.id))),...sessions.map(s=>ref(session(rid,s.id)))];
  const snapshots=await Promise.all(refs.map(r=>tx.get(r)));
  if(!snapshots[0].exists()||snapshots[0].data().archived||snapshots.slice(1,4).some(s=>s.exists()))throw Error('equipmentLocationConflict');
  const current=snapshots.slice(4,4+plan.converted.length);
  if(current.some(s=>!s.exists()||s.data().section!==plan.old.id||s.data().stockModel||JSON.stringify(s.data().updatedAt)!==JSON.stringify(products.find(p=>p.id===s.id).updatedAt)))throw Error('equipmentLocationConflict');
  if(snapshots.slice(4+plan.converted.length).some(s=>s.data()?.status==='open'))throw Error('equipmentOpenSession');
  tx.update(root,{stockModel:'master-v1',equipmentLocations:'bar-locations-v1',...stamp()});
  tx.update(refs[0],{archived:true,...stamp()});
  for(const {id,...fields} of plan.sections)tx.set(ref(restaurant(rid,'sections',id)),{...fields,...stamp()});
  for(const row of plan.converted)tx.set(ref(restaurant(rid,'products',row.id)),{...row.fields,...stamp()});
  audit(rid,tx,{kind:'configuration',entity:'restaurant',target:rid,operation:'splitEquipmentLocations'});
 });
 return plan.converted.length;
}
export async function saveMasterProduct(rid,id,fields,section,quantity,cost,supplier,creating){
 const products=await listRestaurantConfirmed(rid,'products');
 checkMappings(products,id,fields.supplierCodes||[]);
 if(products.some(p=>isMaster(p)&&p.id!==id&&masterKey(p.name)===masterKey(fields.name)))throw new Error('masterDuplicate');
 await runTransaction(db,async tx=>{
   const venue=await tx.get(ref(restaurant(rid)));
   if(!masterMode(venue.data()))throw new Error('masterWorkspaceRequired');
   const target=ref(restaurant(rid,'products',id));
   const old=await tx.get(target);
   if(creating?old.exists():!isMaster(old.data()))throw new Error('masterDuplicate');
   tx.set(target,{...masterEdit(old.data(),fields,section,quantity,cost,supplier),...stamp()});
   audit(rid,tx,{kind:'catalogue',target:id});
 });
}
export async function archiveMasterProduct(rid,id,archived){
 await runTransaction(db,async tx=>{
   const venue=await tx.get(ref(restaurant(rid))),target=ref(restaurant(rid,'products',id));
   const item=await tx.get(target);
   if(!masterMode(venue.data())||!isMaster(item.data()))throw new Error('masterWorkspaceRequired');
   tx.update(target,{archived,...stamp()});
   audit(rid,tx,{kind:'catalogue',target:id,operation:archived?'archiveMasterDrink':'restoreMasterDrink'});
 });
}
export async function createSession(rid, month, plans) {
  if (plans.length < 1 || plans.length > 100 || plans.some(plan => plan.items.length > 300)) {
    throw new Error('sessionLimit');
  }
  await runTransaction(db, async transaction => {
    const monthly = ref(session(rid, month));
    const root=await transaction.get(ref(restaurant(rid)));
    if(equipmentMode(root.data())){const parts=await Promise.all(plans.map(p=>transaction.get(ref(restaurant(rid,'sections',p.id)))));if(parts.some(p=>!p.exists()||p.data().archived))throw Error('equipmentLocationConflict');}
    if ((await transaction.get(monthly)).exists()) throw new Error('duplicateMonth');
    const event = audit(rid, transaction, { kind: 'session', session: month, status: 'open' });
    transaction.set(monthly, {
      status: 'open', required: plans.map(plan => plan.id), approvalCount: 0, lastApproved: '', event, ...stamp(),
    });
    for (const { id, name, department, items, starting, prices = {}, suppliers = {} } of plans) {
      transaction.set(ref(section(rid, month, id)), {
        name, department, items, productIds: items.map(item => item.id), status: 'notStarted',
        assignee: '', round: 'r', reason: '', event: '', ...stamp(),
      });
      if (Object.keys(starting).length || Object.keys(prices).length || Object.keys(suppliers).length) {
        transaction.set(ref(session(rid, month, 'baselines', id)), { quantities: starting, ...(Object.keys(prices).length?{prices}:{}), ...(Object.keys(suppliers).length?{suppliers}:{}) });
      }
    }
  });
}
export async function transition(rid, month, id, action, values = {}) {
  if (action === 'submit') {
    if (!navigator.onLine) throw new Error('onlineRequired');
    await waitForPendingWrites(db);
  }
  await runTransaction(db, async transaction => {
    const target = ref(section(rid, month, id));
    const old = (await transaction.get(target)).data();
    if (!old) throw new Error('staleSection');
    if (values.expectedStatus && (old.status !== values.expectedStatus || old.round !== values.expectedRound)) {
      throw new Error('staleSection');
    }
    const patch = {};
    switch (action) {
      case 'start': Object.assign(patch, { status: 'inProgress', assignee: actor() }); break;
      case 'assign': Object.assign(patch, { status: 'notStarted', assignee: values.assignee }); break;
      case 'submit': patch.status = 'submitted'; break;
      case 'review': patch.status = 'underReview'; break;
      case 'recount':
        Object.assign(patch, { status: 'recount', reason: values.reason, assignee: values.assignee, round: old.round + 'r' });
        break;
      case 'approve': {
        const monthRef = ref(session(rid, month));
        const monthly = (await transaction.get(monthRef)).data();
        patch.status = 'approved';
        transaction.update(monthRef, { approvalCount: monthly.approvalCount + 1, lastApproved: id, ...stamp() });
        break;
      }
      default: throw new Error('staleSection');
    }
    patch.event = audit(rid, transaction, {
      kind: 'section', session: month, section: id, status: patch.status,
      assignee: patch.assignee ?? old.assignee, reason: patch.reason ?? old.reason, round: patch.round ?? old.round,
    });
    transaction.update(target, { ...patch, ...stamp() });
  });
}
export function saveCount(rid, month, sectionId, round, product, quantity, previousEvent, reason = '') {
  const batch = writeBatch(db);
  const event = audit(rid, batch, { kind: 'count', session: month, section: sectionId, round, product, quantity, reason, previousEvent });
  batch.set(ref(count(rid, month, sectionId, round, product)), { quantity, reason, previousEvent, event, ...stamp() });
  return { event, committed: batch.commit() };
}
export function finalise(rid, month) {
  const batch = writeBatch(db);
  const event = audit(rid, batch, { kind: 'session', session: month, status: 'finalised' });
  batch.update(ref(session(rid, month)), { status: 'finalised', event, ...stamp() });
  return batch.commit();
}
export async function backup(rid) {
  const names = ['departments','sections','products','baselines','staff','sessions','audit','stockLedger','parLevels','monthlyGP','staffNames','breakageRequests'];
  const result = Object.fromEntries(await Promise.all(names.map(async name => [name, await listRestaurant(rid, name)])));
  result.sessions = await Promise.all(result.sessions.map(async monthly => ({
    ...monthly,
    baselines: await read(session(rid, monthly.id, 'baselines')),
    sections: await Promise.all((await read(session(rid, monthly.id, 'sections'))).map(async part => ({
      ...part,
      rounds: Object.fromEntries(await Promise.all(Array.from({ length: part.round.length }, async (_, index) => {
        const round = 'r'.repeat(index + 1);
        return [round, await getCounts(rid, monthly.id, part.id, round)];
      }))),
    }))),
  })));
  return { restaurant: rid, exportedAt: new Date().toISOString(), ...result };
}
export async function previousCounts(rid, current) {
  const months = await read(restaurant(rid, 'sessions'));
  const prior = months.filter(month => month.id < current && month.status === 'finalised').sort((a,b) => b.id.localeCompare(a.id))[0];
  if (!prior) {
    const snapshots = await read(session(rid, current, 'baselines'));
    return {
      month: null,
      bySection: {},
      baselines: snapshots.flatMap(part => Object.entries(part.quantities).map(([id, quantity]) => ({ id, quantity }))),
    };
  }
  const parts = await read(session(rid, prior.id, 'sections'));
  const entries = await Promise.all(parts.map(async part => [part.id, Object.fromEntries((await getCounts(rid, prior.id, part.id, part.round)).map(row => [row.id, row.quantity]))]));
  return { month: prior.id, bySection: Object.fromEntries(entries), baselines: [] };
}
