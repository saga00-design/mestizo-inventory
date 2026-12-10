import './styles.css';
import * as db from './data.js';
import { t, language, setLanguage } from './i18n.js';
import * as view from './views.js';
import { compressPhoto, lookupBarcode, readLabel, scanVideo, readInvoiceImage } from './media.js';
import { amount, grossProfit, valuation as stockValuation, replenishment, supplierPrices, invoiceHints } from './report-analysis.js';
import {foodAreas,isFoodSection} from './food-stock.js';
import { parseInventory, parseMasterFile, parseFoodFile, csv, download } from './spreadsheets.js';
import { readCamden } from './camden-import.js';
import { exportRows, makeZip } from './inventory-export.js';
import { makeWorkbook } from './excel-export.js';
import { preferredRestaurant, selectedEquipment, equipmentMatches } from './catalogue-display.js';
import { isFB, venueId, inventoryFor, venueWorkspace } from './inventory-workspaces.js';
import { drinkSections, valueOf, fbFields, selectedLocation, stockNumber } from './fb-stock.js';
import { masterMode, masterId, projectStock } from './master-stock.js';
import {equipmentMode,barIds,combinedEquipment} from './equipment-locations.js';
import { ledgerEntry, progressOf, reconcile, priorMonth, validMonth } from './stock-ledger.js';
import { spotMatches } from './barcode-search.js';
import { attachCodes, codeFilters } from './report-codes.js';
import {reportSelection} from './unified-report.js';
import {breakageRequest,breakageSummary} from './breakage.js';
import { nextSort } from './report-sort.js';
import {readMappings,lookupSupplierCode,invoiceConversion} from './supplier-codes.js';
import {matchVisual,usablePhoto} from './visual-match.js';
import {openCamera,closeCamera} from './photo-camera.js';
import { countStep } from './quick-quantity.js';
import { displayName } from './report-staff.js';
import { columns as detailColumns, defaults as defaultColumns, loadColumns, saveColumns, discrepancy } from './report-columns.js';

// Strip referral tracking without a navigation or losing the current session.
if(location.origin==='https://mestizo-inventory.web.app' && location.pathname==='/'){
  const url=new URL(location.href);
  for(const key of [...url.searchParams.keys()])if(key.startsWith('utm_'))url.searchParams.delete(key);
  if(url.href!==location.href)history.replaceState(history.state,'',url.pathname+url.search+url.hash);
}
const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const now = new Date();
const state = {
  user: null, profile: null, loading: db.configured,
  rid: '', manage: false, tab: 'dashboard', month: '', part: null, pending: false,
  defaultMonth: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2,'0')}`,
  months: [], parts: [], products: [], departments: [], sections: [], staff: [], staffNames: [],
  counts: new Map(), baselines: new Map(), productBaselines: new Map(), previous: null,
  report: null, reportMonth: '', reportFilter:'all', reportDepartment:'', reportSection:'', reportCodeFilter:'all', reportQuery:'', reportSort:{key:'product',direction:'asc'}, reportLoading:false, search: '', barcodeSearch:'', category: '', archived: false,
  configLoading:false, configError:'', configVerified:false, profileError:'', locationFilter:'', equipmentFilter:'', cataloguePage:0,
};
let stopMonths, stopSections, stopPart, stopCounts, scanControls, noticeTimer;
let restaurantVersion = 0, accountVersion = 0, configVersion = 0;
function routeKey(){return 'mestizo-route-v1:'+state.user?.uid;}
function savedRoute(){try{return JSON.parse(localStorage.getItem(routeKey())||'{}')||{};}catch{return {};}}
function saveRoute(){if(!state.user||!state.rid)return;try{localStorage.setItem(routeKey(),JSON.stringify({rid:state.rid,tab:state.tab}));}catch{}}
const writes = new Map();
const failedCounts = new Set();
const quantityWrites=new Set();

function render({ preserveFocus = true } = {}) {
  const focus = document.activeElement;
  const preserve = preserveFocus && app.contains(focus) && (['search','report-search'].includes(focus.id) || focus.dataset?.count);
  const selector = preserve && (focus.id ? '#'+CSS.escape(focus.id) : `[data-count="${CSS.escape(focus.dataset.count)}"]`);
  const value = preserve && focus.value;
  const position = preserve && focus.selectionStart;
  const views = { dashboard: view.dashboard, catalogue: view.catalogue, settings: view.settings, reports: view.reports };
  const content = state.loading ? view.empty('loading')
    : !state.user ? view.loginView(db.configured)
      : state.profileError ? `<p role="alert">${view.text('loadProfileFailed')} (${view.esc(state.profileError)})</p>${view.btn('retryFirebase','retryProfile','','primary')}`
      : !state.rid ? view.empty('noAccess') : state.manage && state.configLoading && !state.configVerified ? view.empty('loadingCatalogue')
      : state.manage && state.configError ? `<p role="alert">${view.text('loadCatalogueFailed')} (${view.esc(state.configError)})</p>${view.btn('retryFirebase','refreshCatalogue','','primary')}`
      : views[state.tab](state);
  app.innerHTML = view.shell(state, content);
  if (selector) {
    const field = app.querySelector(selector);
    if (field) {
      field.focus({ preventScroll: true });
      field.value = value;
      if (position !== null) field.setSelectionRange(position, position);
    }
  }
}
function notify(key) {
  clearTimeout(noticeTimer);
  notice.textContent = t(key);
  notice.hidden = false;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 5500);
}
function showError(error) {
  const key = error?.code === 'permission-denied' ? 'permission'
    : ['unavailable','failed-precondition'].includes(error?.code) && !navigator.onLine ? 'onlineRequired'
      : error?.message;
  notify(key && t(key) !== key ? key : 'error');
}
function clearFilters() { Object.assign(state, { search: '', barcodeSearch:'', visualProductId:'', category: '', cataloguePage:0 }); }
function clearPart() {
  stopPart?.();
  stopPart = null;
  stopCounts?.();
  stopCounts = null;
  Object.assign(state, { part: null, counts: new Map(), pending: false, previous: null, baselines: new Map() });
  clearFilters();
}
function clearRestaurant() {
  closeCamera();
  closeVisual();
  stopScan();
  restaurantVersion++;
  stopMonths?.();
  stopSections?.();
  clearPart();
  Object.assign(state, {
    rid: '', tab: 'dashboard', month: '', manage: false, months: [], parts: [],
    departments: [], sections: [], staff: [], staffNames: [], products: [], report: null, reportMonth: '', reportFilter:'all', reportDepartment:'', reportSection:'', reportCodeFilter:'all', reportQuery:'', reportSort:{key:'product',direction:'asc'}, reportLoading:false,
    archived: false, productBaselines: new Map(), configLoading:false, configError:'', configVerified:false, locationFilter:'', equipmentFilter:'', cataloguePage:0,
  });
}
function fbActive(){return isFB(state.profile?.restaurants.find(r=>r.id===state.rid));}
function equipmentActive(){return equipmentMode(state.profile?.restaurants.find(r=>r.id===state.rid));}
function masterActive(){return masterMode(state.profile?.restaurants.find(r=>r.id===state.rid));}
async function refreshConfiguration() {
  const { rid, manage } = state;
  if (!rid || !manage) return;
  const version = restaurantVersion, request = ++configVersion;
  state.configLoading=true; state.configError='';
  render();
  const groups = ['departments','sections','staff','products','baselines','staffNames','parLevels'];
  try {
    const [departments, sections, staff, products, baselines, staffNames, cataloguePars] = await Promise.all(groups.map(name =>
      db.listRestaurantConfirmed(rid,name).catch(error=>{throw Object.assign(new Error(name),{code:error.code||'unknown'});})));
    if(version!==restaurantVersion||request!==configVersion)return;
    const projected=projectStock(products,baselines,sections);
    Object.assign(state,{departments:departments.filter(d=>!d.archived),sections:sections.filter(s=>!s.archived),
      staff,staffNames,cataloguePars,products:projected.products,productBaselines:projected.quantities,configVerified:true});
    if(fbActive())state.locationFilter=selectedLocation(state.sections,state.products,state.locationFilter);else if(!['__bar__','__kitchen__'].includes(state.equipmentFilter))state.equipmentFilter='__kitchen__';
  }catch(error){
    if(version!==restaurantVersion||request!==configVersion)return;
    state.configError=error.message+': '+(error.code||'unknown');
    throw error;
  }finally{
    if(version===restaurantVersion&&request===configVersion){state.configLoading=false;render();}
  }
}
function openRestaurant(rid) {
  clearRestaurant();
  const restaurant = state.profile.restaurants.find(item => item.id === rid);
  if (!restaurant) { render(); return; }
  state.rid = rid;
  state.reportColumns=loadColumns(localStorage,state.user?.uid,rid);
  state.manage = state.profile.admin || restaurant.role === 'manager';
  const saved=savedRoute();
  state.tab=state.manage ? (saved.rid===rid&&['dashboard','catalogue','reports','settings'].includes(saved.tab)?saved.tab:'catalogue'):'dashboard';
  saveRoute();
  const version = restaurantVersion;
  stopMonths = db.watchSessions(rid, state.manage, rows => {
    if (version !== restaurantVersion) return;
    state.months = rows.sort((a,b) => b.id.localeCompare(a.id));
    if (!state.months.some(month => month.id === state.month)) {
      openMonth(state.months[0]?.id || '');
    } else {
      render();
    }
  }, showError);
  refreshConfiguration().catch(showError);
  render();
}
function openMonth(month) {
  stopSections?.();
  clearPart();
  Object.assign(state, { month, parts: [] });
  if (month) {
    const version = restaurantVersion;
    stopSections = db.watchSections(state.rid, month, state.manage, rows => {
      if (version !== restaurantVersion || state.month !== month) return;
      state.parts = rows.sort((a,b) => a.department.localeCompare(b.department) || a.name.localeCompare(b.name));
      render();
    }, showError);
  }
  render();
}
function canReadCounts(part) {
  return state.manage || (part.assignee === state.user.uid && ['inProgress','recount','submitted','underReview'].includes(part.status));
}
function selectPart(part) {
  clearPart();
  state.part = part;
  const { rid, month } = state;
  const openCounts = updated => {
    stopCounts?.();
    stopCounts = null;
    state.counts = new Map();
    state.pending = false;
    if (!canReadCounts(updated)) return;
    stopCounts = db.watchCounts(rid, month, updated.id, updated.round, (rows, pending) => {
      if (state.rid !== rid || state.month !== month || state.part?.id !== updated.id || state.part.round !== updated.round) return;
      state.counts = new Map(rows.map(row => [row.id,row]));
      state.pending = pending;
      render();
    }, error => {
      if (error.code !== 'permission-denied') showError(error);
    });
  };
  openCounts(part);
  stopPart = db.watchSection(rid, month, part.id, updated => {
    if (state.rid !== rid || state.month !== month || state.part?.id !== part.id) return;
    const changed = !updated || updated.round !== state.part.round
      || canReadCounts(updated) !== canReadCounts(state.part);
    if (!updated) clearPart();
    else {
      state.part = updated;
      if (changed) openCounts(updated);
    }
    render({ preserveFocus: !changed });
  }, error => {
    clearPart();
    render();
    showError(error);
  });
  if (state.manage) db.previousCounts(rid, month).then(previous => {
    if (state.rid !== rid || state.month !== month || state.part?.id !== part.id) return;
    state.previous = previous;
    state.baselines = new Map(previous.baselines.map(item => [item.id,item.quantity]));
    render();
  }).catch(showError);
  render({ preserveFocus: false });
}

function showDialog(kind, id = '') {
  closeCamera();
  const [title, content] = view.dialogContent(state, kind, id);
  dialog.innerHTML = `<div class="heading"><h2>${view.text(title)}</h2>${view.btn('close','close','','quiet')}</div>${content}`;
  if (!dialog.open) dialog.showModal();
  if(kind==='spot'){const form=spotForm();spotDrafts.set(form,{draft:new Map(),saved:new Map(),section:'',category:'',visual:'',busy:false});refreshSpotPicker();}
}
let breakageItems=[],breakageRequests=[];
function breakageForm(){return dialog.querySelector('form[data-form="breakage"]');}
async function showBreakage(){
 if(fbActive())throw Error('permission');online();
 const version=restaurantVersion,account=accountVersion,rid=state.rid;
 if(state.manage)await db.publishBreakageCatalog(rid);
 const [items,requests]=await Promise.all([db.listBreakageCatalog(rid),db.listBreakageRequests(rid,state.manage)]);
 if(version!==restaurantVersion||account!==accountVersion)return;
 breakageItems=items;breakageRequests=requests;showDialog('breakage');refreshBreakagePicker();
 const queue=dialog.querySelector('[data-breakage-queue]');queue.innerHTML=view.breakageQueue(state,requests);
}
function refreshBreakagePicker(auto=false){
 const form=breakageForm();if(!form)return;
 const section=form.elements.breakageLocation.value,search=form.elements.breakageSearch.value,barcode=form.dataset.barcode||'',visual=form.dataset.visual||'';
 const locations=[...new Map(breakageItems.map(p=>[p.section,{id:p.section,name:p.location}])).values()].sort((a,b)=>a.name.localeCompare(b.name));
 form.elements.breakageLocation.innerHTML='<option value="">'+view.text('all')+'</option>'+view.opts(locations,section);
 const rows=spotMatches(breakageItems,{name:search,barcode,section}).filter(p=>!visual||p.id===visual),select=form.elements.product,old=select.value;
 select.innerHTML='<option value="">'+view.text('choose')+'</option>'+view.opts(rows.map(p=>({id:p.id,name:p.name+' · '+p.location})),rows.some(p=>p.id===old)?old:auto&&rows.length===1?rows[0].id:'');
 form.querySelector('[data-breakage-match]').textContent=rows.length+' '+t('spotMatches')+(barcode?' · '+barcode:'');
 const item=rows.find(p=>p.id===select.value),preview=form.querySelector('[data-breakage-preview]');
 preview.innerHTML=item?view.breakagePreview(item):'';
}
function updateInvoiceHints(form){const output=form.querySelector('[data-invoice-hints]'),hints=invoiceHints(form.elements.invoiceText.value,state.products,form.elements.invoiceLocation.value,form.elements.supplier.value);output.innerHTML=view.invoiceHintRows(state,hints);}
function invoiceLineState(row,auto=false){
 const form=row.closest('form'),i=row.dataset.line,code=form.elements['supplier_code_'+i].value,supplier=form.elements.supplier.value,select=form.elements['product_'+i],status=row.querySelector('[data-pack-preview]');
 try{const matches=code?lookupSupplierCode(state.products,supplier,code,form.elements.invoiceLocation.value):[];
 if(auto&&code){if(matches.length===1)select.value=matches[0].product.id;else if(!matches.some(x=>x.product.id===select.value))select.value='';}
 const match=matches.find(x=>x.product.id===select.value);
 if(code&&!match){status.textContent=t(matches.length?'chooseCodeLocation':'supplierCodeInvalid');return;}
 const mode=form.elements['pack_mode_'+i].value,pack=mode==='pack'?match?.mapping.packSize:1;
 if(!pack){status.textContent=t('supplierCodeInvalid');return;}
 const q=form.elements['qty_'+i].value,c=form.elements['cost_'+i].value;
 status.textContent=(match?t('match_code')+' · '+match.mapping.packSize+' '+match.mapping.unit+' / '+t('supplierPacks')+' · ':'')+(q!==''&&c!==''?(()=>{const x=invoiceConversion(Number(q),Number(c),pack);return x.quantity+' '+(match?.product.unit||t('countingUnits'))+' · £'+x.cost.toFixed(4)+' / '+t('countingUnits')+' · £'+x.lineNet.toFixed(2);})():'');
 }catch(e){status.textContent=t(e.message);}
}
const spotDrafts=new WeakMap();
function spotForm(){return dialog.querySelector('form[data-form="spot"]');}
function spotState(form=spotForm()){return form&&spotDrafts.get(form);}
function spotProducts(){return state.products.filter(p=>!p.archived&&p.section&&state.sections.some(s=>s.id===p.section));}
function spotField(form,id){return form.querySelector('[data-spot-count="'+CSS.escape(id)+'"]');}
function updateSpotProgress(form){
 const d=spotState(form);if(!d)return;const products=spotProducts(),entered=new Set([...d.saved.keys(),...d.draft.keys()]),count=products.filter(p=>entered.has(p.id)).length;
 form.querySelector('[data-spot-progress]').textContent=count+' / '+products.length+' '+t('counted');const progress=form.querySelector('[data-spot-progress-bar]');progress.max=Math.max(1,products.length);progress.value=count;
 form.querySelector('[data-spot-pending]').textContent=d.draft.size+' '+t('spotReady')+' · '+d.saved.size+' '+t('spotSaved');form.querySelector('button[type=submit]').disabled=d.busy||!d.draft.size;
}
function setSpotEntry(form,id,raw,bad=false){
 const d=spotState(form);if(!d||d.busy||!spotProducts().some(p=>p.id===id))return;
 if(bad)d.draft.set(id,'invalid');else if(raw==='')d.draft.delete(id);else d.draft.set(id,raw);
 const field=spotField(form,id),mark=field?.closest('[data-spot-card]')?.querySelector('[data-spot-mark]'),has=d.draft.has(id),saved=d.saved.has(id);
 if(mark){mark.className='count-mark '+(bad?'missed':has||saved?'done':'missed');mark.textContent=t(bad?'error':has?(Number(raw)===0?'zeroConfirmed':'spotReady'):saved?'spotSaved':'notCounted');}
 updateSpotProgress(form);
}
function refreshSpotPicker({autoSelect=false}={}){
 const form=spotForm(),d=spotState(form);if(!form||!d)return;const products=spotProducts(),sections=state.sections.filter(s=>products.some(p=>p.section===s.id));
 if(d.section&&!sections.some(s=>s.id===d.section))d.section='';
 if(!d.initialized){d.section=sections[0]?.id||'';d.initialized=true;}
 const all=sections.map(s=>({id:s.id,name:s.name,count:products.filter(p=>p.section===s.id).length}));
 form.querySelector('[data-spot-locations]').innerHTML=[...all,{id:'',name:t('all'),count:products.length}].map(s=>'<button type="button" data-action="spotLocation" data-value="'+view.esc(s.id)+'" '+(s.id===d.section?'aria-current="page"':'')+'><span>'+view.esc(s.name)+'</span><strong>'+s.count+' '+view.text('products')+'</strong></button>').join('');
 const list=products.filter(p=>!d.section||p.section===d.section),cats=[...new Set(list.map(p=>p.category).filter(Boolean))].sort();if(!cats.includes(d.category))d.category='';
 const category=form.querySelector('#spot-category');category.innerHTML='<option value="">'+view.text('all')+'</option>'+view.opts(cats.map(id=>({id,name:id})),d.category);
 const barcode=form.dataset.barcode||'',name=form.querySelector('#spot-search').value,statusFilter=form.querySelector('#spot-status-filter').value;
 const rows=spotMatches(list,{name,barcode,section:d.section}).filter(p=>(!d.visual||p.id===d.visual)&&(!d.category||p.category===d.category)&&(!statusFilter||(statusFilter==='entered')===(d.draft.has(p.id)||d.saved.has(p.id))));
 const status=form.querySelector('[data-spot-status]'),code=form.querySelector('[data-spot-barcode]');
 status.textContent=rows.length?rows.length+' '+t('spotMatches'):t(barcode?'spotBarcodeMissing':'noProducts');
 code.hidden=!barcode&&!d.visual;code.replaceChildren();
 if(barcode||d.visual){const label=document.createElement('span');label.textContent=barcode?t('barcode')+': '+barcode:t('visualSelected');const button=document.createElement('button');button.type='button';button.dataset.action='clearSpotBarcode';button.className='quiet';button.textContent=t(barcode?'clearBarcode':'clearVisual');code.append(label,button);}
 form.querySelector('[data-spot-grid]').innerHTML=rows.length?view.spotCards(state,rows,d.draft,d.saved):view.empty(barcode?'spotBarcodeMissing':'noProducts');
 updateSpotProgress(form);
 if(autoSelect&&rows.length===1)spotField(form,rows[0].id)?.focus();
}
async function saveSpotCounts(form){
 const d=spotState(form);if(!state.manage||!d||d.busy||!d.draft.size)return;online();
 const rid=state.rid,version=restaurantVersion,account=accountVersion,date=form.elements.date.value,note=form.elements.note.value,rows=[...d.draft].map(([id,raw])=>({id,quantity:quantity(raw)}));
 const chunks=[];for(let i=0;i<rows.length;i+=50)chunks.push(ledgerEntry({kind:'spot',date,note,spotLines:rows.slice(i,i+50)},state.products));
 if(!confirm(rows.length+' '+t('spotSaveConfirm')))return;
 d.busy=true;form.inert=true;updateSpotProgress(form);
 try{
  for(const entry of chunks){
   if(version!==restaurantVersion||account!==accountVersion||!form.isConnected)return;
   await db.saveLedger(rid,db.newId(),entry.fields);
   for(const l of entry.fields.lines){d.saved.set(l.productId,l.quantity);d.draft.delete(l.productId);}
  }
  if(version===restaurantVersion&&account===accountVersion){notify('saved');if(state.tab==='reports')await refreshReport(date.slice(0,7));}
 }finally{d.busy=false;form.inert=false;if(form.isConnected){if(d.saved.size)form.elements.date.readOnly=true;refreshSpotPicker();}}
}
function canCloseSpot(){const d=spotState();return !d||(!d.busy&&(!d.draft.size||confirm(t('spotDiscard'))));}
let visualOverlay=null;
function closeVisual(){closeCamera();if(visualOverlay){const d=visualOverlay;visualOverlay=null;if(d.open)d.close();d.remove();}}
function openReportPhoto(id){
 const row=state.report?.rows.find(r=>r.id===id);if(!state.manage||!row)return;
 const product=state.products.find(p=>p.id===id&&!p.archived),photo=product?product.photo:row.photo;if(!usablePhoto(photo))return;
 closeVisual();const d=document.createElement('dialog');visualOverlay=d;d.className='photo-viewer';d.innerHTML='<div class="heading"><h2>'+view.esc(product?.name||row.name)+'</h2>'+view.btn('close','closeVisual','','quiet')+'</div><img src="'+view.esc(photo)+'" alt="'+view.esc(product?.name||row.name)+'">';document.body.append(d);d.addEventListener('cancel',e=>{e.preventDefault();closeVisual();});d.showModal();
}
function openVisual(target){
 const form=target==='breakage'?breakageForm():target==='spot'?spotForm():target.startsWith('invoice:')?dialog.querySelector('form[data-form="invoice"]'):null;
 let products;
 if(target==='breakage'&&form)products=breakageItems.filter(p=>!form.elements.breakageLocation.value||p.section===form.elements.breakageLocation.value);
 else if(target==='spot'&&form)products=spotProducts().filter(p=>!spotState(form)?.section||p.section===spotState(form).section);
 else if(target.startsWith('invoice:')&&form)products=state.products.filter(p=>!form.elements.invoiceLocation.value||p.section===form.elements.invoiceLocation.value);
 else if(target==='search'&&state.tab==='dashboard'&&state.part)products=state.part.items;
 else if(target==='search'&&state.tab==='catalogue'&&state.manage){const isBar=p=>['bar-1','bar-2','bodega-esquina'].includes(p.section)||state.sections.some(s=>s.id===p.section&&/bar inventory/i.test(s.name));products=state.products.filter(p=>!p.archived&&(fbActive()?isFoodSection(p.section)===(state.fbCatalogue==='food'):isBar(p)===(state.equipmentFilter==='__bar__')));}
 else return;
 products=products.filter(p=>!p.archived&&usablePhoto(p.photo));
 if(!products.length){notify('visualNoPhotos');return;}
 closeVisual();stopScan();const d=document.createElement('dialog');visualOverlay=d;d.className='visual-scanner';
 d.innerHTML='<div class="heading"><h2>'+view.text('visualScan')+'</h2>'+view.btn('close','closeVisual','','quiet')+'</div><p>'+view.text('visualHelp')+'</p><button type="button" class="primary" data-visual-camera>'+view.text('visualCapture')+'</button><label class="field"><span>'+view.text('galleryPhoto')+'</span><input type="file" accept="image/*" data-visual-file></label><p role="status" data-visual-status></p><div data-visual-results></div>';
 const version=restaurantVersion,account=accountVersion,part=state.part?.id,tab=state.tab;let request=0;
 const valid=()=>visualOverlay===d&&d.isConnected&&version===restaurantVersion&&account===accountVersion&&part===state.part?.id&&tab===state.tab&&(!form||form.isConnected&&dialog.open);
 d.addEventListener('cancel',e=>{e.preventDefault();closeVisual();});
 const compare=async file=>{if(!file||!valid())return;const run=++request,status=d.querySelector('[data-visual-status]'),results=d.querySelector('[data-visual-results]');results.replaceChildren();status.textContent=t('loading');
 try{const matches=await matchVisual(file,products,(n,total)=>{if(valid()&&run===request)status.textContent=t('loading')+' '+n+'/'+total;},()=>!valid()||run!==request);if(!valid()||run!==request)return;
 status.textContent=t(matches.length?'visualReview':'visualNoPhotos');
 for(const group of matches){const card=document.createElement('div');card.className='visual-match-row';const image=document.createElement('img');image.src=group.photo;image.alt='';card.append(image);const content=document.createElement('div'),title=document.createElement('strong');title.textContent=group.name;content.append(title);
 for(const item of group.items){const button=document.createElement('button');button.type='button';button.textContent=(state.sections.find(s=>s.id===item.section)?.name||item.location||item.name);button.addEventListener('click',()=>{if(!valid()||run!==request)return;closeVisual();if(target==='breakage'){delete form.dataset.barcode;form.dataset.visual=item.id;form.elements.breakageLocation.value=item.section;form.elements.breakageSearch.value='';refreshBreakagePicker(true);form.elements.quantity.focus();}else if(target==='spot'){delete form.dataset.barcode;const d=spotState(form);d.section=item.section;d.category='';d.visual=item.id;form.querySelector('#spot-search').value='';form.querySelector('#spot-status-filter').value='';refreshSpotPicker({autoSelect:true});}else if(target.startsWith('invoice:')){const i=target.split(':')[1],select=form.elements['product_'+i];if(select){select.value=item.id;invoiceLineState(select.closest('[data-line]'));form.elements['qty_'+i].focus();}}else{state.search='';state.barcodeSearch='';state.visualProductId=item.id;state.category='';state.cataloguePage=0;render({preserveFocus:false});}});content.append(button);}
 card.append(content);results.append(card);}
 }catch{if(valid()&&run===request)status.textContent=t('visualScanError');}
 };
 d.addEventListener('change',e=>{if(e.target.matches('[data-visual-file]'))compare(e.target.files?.[0]);});
 d.querySelector('[data-visual-camera]').addEventListener('click',()=>openCamera(t,compare));
 document.body.append(d);d.showModal();
}
const capturedFiles=new WeakMap();
function photoFile(field){return field&&(capturedFiles.get(field)||field.files?.[0]);}
function previewSelectedPhoto(field,file){const form=field.form,preview=form?.querySelector('[data-photo-preview="'+CSS.escape(field.name)+'"]'),status=form?.querySelector('[data-photo-selected="'+CSS.escape(field.name)+'"]');if(status)status.textContent=file?file.name:'';if(!preview)return;preview.hidden=!file;if(file){const url=URL.createObjectURL(file);preview.onload=preview.onerror=()=>URL.revokeObjectURL(url);preview.src=url;}else preview.removeAttribute('src');}
function takeFormPhoto(name){const form=dialog.querySelector('form[data-form]'),field=form?.elements[name];if((!state.manage&&name!=='evidence')||!dialog.open||!field||field.type!=='file'||!['photo','label','invoiceImage','evidence'].includes(name))return;const version=restaurantVersion,account=accountVersion;openCamera(t,file=>{if(!dialog.open||!field.isConnected||version!==restaurantVersion||account!==accountVersion)return;field.value='';capturedFiles.set(field,file);previewSelectedPhoto(field,file);if(name==='label')readLabelIntoForm(field,file).catch(showError);},{productFrame:name==='photo'});}
async function readLabelIntoForm(field,file){notify('loading');const form=field.form,label=await readLabel(file);if(!label)throw Error('ocrError');if(dialog.open&&dialog.contains(form)&&photoFile(field)===file){form.elements.name.value=label;notify('saved');}}
let finishScan=null;
function stopScan() {
  const overlay=document.querySelector('#scanner');
  finishScan=null;
  scanControls?.stop();
  scanControls = null;
  const video=overlay?.querySelector('video');
  video?.srcObject?.getTracks?.().forEach(track=>track.stop());
  if(video)video.srcObject=null;
  if(overlay?.open)overlay.close();
  overlay?.remove();
}
async function scan(target) {
  stopScan();
  const overlay = document.createElement('dialog');
  overlay.id = 'scanner';
  overlay.innerHTML = `<div class="heading"><h2>${view.text('scan')}</h2>${view.btn('close','stopScan','','quiet')}</div>
    <p>${view.text('camera')}</p><video autoplay playsinline muted></video>
    <p data-camera-status role="status" class="muted"></p>
    <div class="manual-barcode"><input id="manual-barcode" type="text" maxlength="100" inputmode="numeric" autocomplete="off" aria-label="${view.text('barcode')}" placeholder="${view.text('barcode')}">${view.btn('useBarcode','useBarcode','','primary')}</div>`;
  const version=restaurantVersion,account=accountVersion,part=state.part?.id,tab=state.tab,origin=target==='spot'?spotForm():target==='breakage'?breakageForm():null;
  document.body.append(overlay);
  overlay.addEventListener('cancel', event => { event.preventDefault(); stopScan(); });
  const accept=raw=>{
    const barcode=String(raw??'').trim();
    if(!barcode||barcode.length>100||!overlay.isConnected||version!==restaurantVersion||account!==accountVersion||part!==state.part?.id||tab!==state.tab)return;
    stopScan();
    if(target==='product'){
      const input=dialog.querySelector('[name=barcode]');
      if(input)input.value=barcode;
    }else if(target==='breakage'){
      if(!origin||!dialog.open||breakageForm()!==origin)return;
      origin.dataset.barcode=barcode;delete origin.dataset.visual;origin.elements.breakageSearch.value='';refreshBreakagePicker(true);
    }else if(target==='spot'){
      if(!origin||!dialog.open||spotForm()!==origin)return;
      origin.dataset.barcode=barcode;origin.querySelector('#spot-search').value='';const d=spotState(origin);d.visual='';d.category='';origin.querySelector('#spot-status-filter').value='';refreshSpotPicker({autoSelect:true});
    }else{
      state.search='';state.barcodeSearch=barcode;state.visualProductId='';state.category='';state.cataloguePage=0;
      render({preserveFocus:false});
    }
  };
  finishScan=accept;
  overlay.querySelector('#manual-barcode').addEventListener('keydown',event=>{
    if(event.key==='Enter'){event.preventDefault();accept(event.target.value);}
  });
  overlay.showModal();
  try {
    const controls=await scanVideo(overlay.querySelector('video'),accept);
    if(overlay.isConnected)scanControls=controls;
    else controls.stop();
  } catch {
    if(overlay.isConnected){
      overlay.querySelector('[data-camera-status]').textContent=t('scanError');
      overlay.querySelector('video').hidden=true;
      overlay.querySelector('#manual-barcode').focus();
    }
  }
}

function countKey(product) {
  return JSON.stringify([state.rid,state.month,state.part.id,state.part.round,product]);
}
function quantity(value) {
  const number = Number(value);
  if (String(value).trim() === '' || !Number.isFinite(number) || number < 0 || number > 1000000) throw new Error('error');
  return number;
}
function saveCount(product, value, reason) {
  const key = countKey(product);
  const previous = writes.get(key)?.event ?? state.counts.get(product)?.event ?? '';
  const write = db.saveCount(state.rid,state.month,state.part.id,state.part.round,product,value,previous,reason);
  writes.set(key,{...write,quantity:value});
  const pendingWrite=writes.get(key);
  failedCounts.delete(key);
  state.pending = true;
  const sync = document.querySelector('#sync-status');
  if (sync) sync.textContent = t('saving');
  write.committed.then(() => {
    if (writes.get(key) === pendingWrite) writes.delete(key);
  }, () => {
    if (writes.get(key) === pendingWrite) writes.delete(key);
    failedCounts.add(key);
    notify('countConflict');
  });
  return write.committed;
}
function online() {
  if (!navigator.onLine) throw new Error('onlineRequired');
}
async function transition(action, changes = {}) {
  online();
  const { rid, month, part } = state;
  if (!part) throw new Error('staleSection');
  if (action === 'submit' || action === 'approve') {
    const keys = part.items.map(item => countKey(item.id));
    if (keys.some(key => failedCounts.has(key))) throw new Error('countConflict');
    await Promise.all(keys.map(key => writes.get(key)?.committed));
    const saved=await db.getCountsConfirmed(rid,month,part.id,part.round);const ids=new Set(saved.map(r=>r.id));if(part.items.some(i=>!ids.has(i.id)))throw Error('countMissing');
  }
  await db.transition(rid, month, part.id, action, {
    expectedStatus: part.status, expectedRound: part.round, ...changes,
  });
  notify('saved');
}

async function computeReport(month) {
  const rid = state.rid;
  const fb=fbActive();
  const [previous, parts, valuation, ledger, pars, gp] = await Promise.all([
    db.previousCounts(rid,month),
    db.listSessionSections(rid,month),
    fb?db.listSessionValuation(rid,month):Promise.resolve([]),db.listLedger(rid,month),db.listParLevels(rid),fb?db.readMonthlyGP(rid,month):Promise.resolve(null),
  ]);
  const baselines = new Map(previous.baselines.map(item => [item.id,item.quantity]));
  const rows = [];
  const departmentStats = new Map();
  const employeeStats = new Map();
  const add = (map, key, label, done, total) => {
    const row = map.get(key) || { label, done: 0, total: 0 };
    row.done += done;
    row.total += total;
    row.percent = row.total ? Math.round(row.done * 100 / row.total) : 0;
    map.set(key,row);
  };
  const snapshots = await Promise.all(parts.map(async part => ({
    part, counts: new Map((await db.getCountsConfirmed(rid,month,part.id,part.round)).map(row => [row.id,row])),
  })));
  for (const { part, counts } of snapshots) {
    add(departmentStats,part.department,part.department,counts.size,part.items.length);
    const name = displayName(part.assignee,state.staff,state.staffNames,t('staffNameMissing'),t('available'));
    add(employeeStats,part.assignee,name,counts.size,part.items.length);
    for (const item of part.items) {
      const old = previous.bySection[part.id]?.[item.id] ?? baselines.get(item.id);
      const counted=counts.get(item.id),current=counted?.quantity;
      const privateData=valuation.find(v=>v.id===part.id),costPrice=privateData?.prices?.[item.id];
      rows.push({ section: part.name, sectionId:part.id, department: part.department, assignee:part.assignee||'', countedById:counted?.updatedBy||'', id:item.id, name: item.name, unit: item.unit, barcode: item.barcode, category:item.category, location:item.location, notes:item.notes, photo:item.photo, month, status:part.status, countedBy:counted?.updatedBy?displayName(counted.updatedBy,state.staff,state.staffNames,t('staffNameMissing')):'', countDate:counted?.updatedAt?.toDate?.().toISOString()||'',
        ...(fbActive()?{supplier:privateData?.suppliers?.[item.id],costPrice,stockValue:valueOf(old,costPrice),nextValue:valueOf(current,costPrice)}:{}),
        current, previous: old, difference: discrepancy(old,current) });
    }
  }
  const planned = new Set(parts.flatMap(part => part.items.map(item => item.id)));
  for (const product of state.products.filter(product => !product.archived && !planned.has(product.id))) {
    rows.push({ section: state.sections.find(part => part.id === product.section)?.name || '', sectionId:product.section, department:state.departments.find(d=>d.id===state.sections.find(p=>p.id===product.section)?.department)?.name||'', name: product.name,
      id:product.id, unit: product.unit, barcode: product.barcode, category:product.category, location:product.location, notes:product.notes, photo:product.photo, countDate:product.countDate, month, status:'not in session', missing: true });
  }
  const openingVerified=previous.month===priorMonth(month),result=reconcile(rows,ledger,openingVerified),observations=new Map();
  for(const r of rows){if(typeof r.current==='number')observations.set(r.id,{quantity:r.current,date:r.countDate||month,source:'monthlyCount'});}
  for(const e of ledger.filter(e=>e.kind==='spot').sort((a,b)=>a.date.localeCompare(b.date)||(a.updatedAt?.seconds||0)-(b.updatedAt?.seconds||0))){for(const l of e.lines){const old=observations.get(l.productId),date=e.date;if(!old||date>String(old.date).slice(0,10)){observations.set(l.productId,{quantity:l.quantity,date,source:'spot'});}}}
  let opening,closing;
  if(fb&&openingVerified){const previousPrices=await db.listSessionValuation(rid,previous.month),prices=new Map(previousPrices.flatMap(p=>Object.entries(p.prices||{}))),oldRows=Object.entries(previous.bySection).flatMap(([section,items])=>Object.entries(items).map(([id,quantity])=>({id,quantity})));
    opening=stockValuation(oldRows,prices);}
  if(fb&&parts.length&&parts.every(p=>p.status==='approved'))closing=stockValuation(rows.filter(r=>!r.missing).map(r=>({id:r.id,quantity:r.current})),new Map(rows.map(r=>[r.id,r.costPrice])));
  return {month,prior:previous.month,...result,breakages:breakageSummary(ledger),progress:progressOf(rows),openingVerified,opening,closing,gp,gpResult:gp?grossProfit(gp):null,pars,replenishment:replenishment(state.products,pars,observations),ledger:ledger.sort((a,b)=>b.date.localeCompare(a.date)),departments:[...departmentStats.values()],employees:[...employeeStats.values()]};
}
let reportRequest=0;
async function refreshReport(month=state.reportMonth||state.month||state.defaultMonth){
 if(!state.manage||!validMonth(month))return;
 online();const version=restaurantVersion,account=accountVersion,request=++reportRequest;
 state.reportMonth=month;state.reportLoading=true;state.report=null;render();
 try{const report=await computeReport(month);if(version===restaurantVersion&&account===accountVersion&&request===reportRequest)state.report=report;}
 finally{if(version===restaurantVersion&&account===accountVersion&&request===reportRequest){state.reportLoading=false;render();}}
}
function exportConsumption(){
 const r=state.report;if(!state.manage||!r)throw Error('permission');
 const fields=['section','name','currentBarcode','supplierCode','unit','countStatus','countedBy','countDate','previous','purchased','returned','inbound','outbound','expectedStock','current','difference','consumption','wasted','broken','unclassified','status'];
 download(state.rid+'-'+r.month+'-consumption.csv','\uFEFF'+csv([fields,...attachCodes(r.rows,state.products).map(x=>fields.map(k=>x[k]??''))]),'text/csv;charset=utf-8');
}
async function showActivity(rid=state.rid) {
  const version=restaurantVersion,account=accountVersion;
  const [events,staff,names]=await Promise.all([db.listRestaurant(rid,'audit'),db.listRestaurant(rid,'staff'),db.listRestaurant(rid,'staffNames')]);
  if(version!==restaurantVersion||account!==accountVersion)return;
  const rows = events.sort((a,b) => (b.at?.seconds || 0) - (a.at?.seconds || 0));
  const label = { count:'auditCount', section:'auditSection', configuration:'auditConfiguration',
    catalogue:'auditCatalogue', session:'auditSession', membership:'auditMembership' };
  dialog.innerHTML = `<div class="heading"><h2>${view.text('activity')}</h2>${view.btn('close','close','','quiet')}</div>
    <ul class="plain activity">${rows.slice(0,150).map(row => `<li><div><strong>${view.text(label[row.kind] || 'activity')}</strong>
    <div>${view.esc([row.session,row.section,row.product,row.quantity,row.reason]
      .filter(value => value !== undefined && value !== '').join(' · '))}</div>
    <small>${view.esc(displayName(row.actor,staff,names,t('staffNameMissing')))}</small></div>
    <time>${view.esc(row.at?.toDate().toLocaleString(language()))}</time></li>`).join('')}</ul>`;
  if(!dialog.open)dialog.showModal();
}
function downloadInventory(records, filename, withPhotos) {
  if(withPhotos==='excel'){
    download(filename+'.xlsx',makeWorkbook(records),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return;
  }
  const {rows,files}=exportRows(records,withPhotos);
  const content='\uFEFF'+csv(rows);
  if(withPhotos){
    const zip=makeZip([{name:'inventory.csv',bytes:content},...files]);
    download(filename+'-with-photos.zip',zip,'application/zip');
  }else download(filename+'.csv',content,'text/csv;charset=utf-8');
}
function exportCsv(withPhotos=false) {
  const {report,rid}=state;
  if(!state.manage||!report)throw new Error('permission');
  const records=reportSelection(state).rows.map(row=>({...row,photo:row.currentPhoto}));
  if(withPhotos==='excel'){download(`${rid}-${report.month}-stock-report.xlsx`,makeWorkbook(records,{unified:true}),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');return;}
  const {rows,files}=exportRows(records,withPhotos,{unified:true});const content='\uFEFF'+csv(rows);if(withPhotos)download(`${rid}-${report.month}-stock-report.zip`,makeZip([{name:'inventory.csv',bytes:content},...files]),'application/zip');else download(`${rid}-${report.month}-stock-report.csv`,content,'text/csv;charset=utf-8');
}
async function exportCatalogue(withPhotos=false) {
  if(!state.manage)throw new Error('permission');
  online();
  const rid=state.rid, version=restaurantVersion;
  const [products,sections,departments,baselines,months]=await Promise.all(
    ['products','sections','departments','baselines','sessions'].map(group=>db.listRestaurant(rid,group)));
  const latest=months.sort((a,b)=>b.id.localeCompare(a.id))[0];
  const counts=new Map(), statuses=new Map();
  if(latest){
    const parts=await db.listSessionSections(rid,latest.id);
    await Promise.all(parts.map(async part=>{
      for(const item of part.items)statuses.set(item.id,part.status);
      for(const count of await db.getCounts(rid,latest.id,part.id,part.round))counts.set(count.id,count.quantity);
    }));
  }
  if(version!==restaurantVersion||!state.manage)throw new Error('permission');
  const projected=projectStock(products,baselines,sections),base=projected.quantities;
  const records=projected.products.filter(p=>!p.archived).map(p=>{
    const part=sections.find(s=>s.id===p.section), previous=base.get(p.id), current=counts.get(p.id);
    return {...p,section:part?.name||'',department:departments.find(d=>d.id===part?.department)?.name||'',
      previous,current,difference:previous===undefined||current===undefined?undefined:current-previous,
      ...(fbActive()?{stockValue:valueOf(previous,p.costPrice),nextValue:valueOf(current,p.costPrice)}:{}),
      month:statuses.has(p.id)?latest?.id||'':'',status:statuses.get(p.id)||''};
  }).sort((a,b)=>a.section.localeCompare(b.section)||String(a.category||'').localeCompare(String(b.category||''))||String(a.name||'').localeCompare(String(b.name||'')));
  downloadInventory(records,`${rid}-catalogue-${new Date().toISOString().slice(0,10)}`,withPhotos);
}

async function handleAction(action, value) {
  switch (action) {
    case 'settingsChoose': {if(!state.manage||state.tab!=='settings'||!['import','backup','activity','archive'].includes(value))throw Error('permission');const parent=venueId(state.profile.restaurants.find(p=>p.id===state.rid)),choices=['equipment','fb'].map(type=>({type,target:inventoryFor(state.profile.restaurants,parent,type)})).filter(x=>x.target&&(state.profile.admin||x.target.role==='manager'));dialog.innerHTML=`<div class="heading"><h2>${view.text(value==='archive'?'archived':value)}</h2>${view.btn('close','close','','quiet')}</div><p>${view.text('chooseInventory')}</p><div class="actions">${choices.map(x=>view.btn(x.type==='fb'?'fbStock':'equipmentStock','settingsInventory',JSON.stringify([value,x.target.id]),'primary')).join('')}</div>`;if(!dialog.open)dialog.showModal();break;}
    case 'settingsInventory': {if(!state.manage||state.tab!=='settings')throw Error('permission');const [task,rid]=JSON.parse(value),target=state.profile.restaurants.find(p=>p.id===rid),current=state.profile.restaurants.find(p=>p.id===state.rid);if(!target||venueId(target)!==venueId(current)||!(state.profile.admin||target.role==='manager')||!['import','backup','activity','archive'].includes(task))throw Error('permission');if(task==='backup'){online();const data=await db.backup(rid);download(`${rid}-backup.json`,JSON.stringify(data,null,2),'application/json');dialog.close();break;}if(task==='activity'){await showActivity(rid);break;}if(writes.size||quantityWrites.size||state.pending){notify('saving');break;}dialog.close();if(rid!==state.rid){openRestaurant(rid);await refreshConfiguration();if(state.rid!==rid||!state.configVerified)break;}state.tab='settings';saveRoute();if(task==='import'){render();showDialog('import');}else{state.archived=true;state.tab='catalogue';clearFilters();render();}break;}
    case 'breakage': await showBreakage();break;
    case 'reviewBreakage': {if(!state.manage||fbActive())throw Error('permission');const [id,approve]=JSON.parse(value);if(!confirm(t(approve?'approveBreakageConfirm':'rejectBreakageConfirm')))break;await db.reviewBreakage(state.rid,id,approve);notify('saved');await showBreakage();if(state.tab==='reports')await refreshReport();break;}
    case 'breakageStep': {const form=breakageForm();if(form){const q=Number(form.elements.quantity.value)||1;form.elements.quantity.value=String(Math.max(1,Math.min(1000000,q+Number(value))));}break;}
    case 'clearBreakageSearch': {const form=breakageForm();if(form){delete form.dataset.barcode;delete form.dataset.visual;form.elements.breakageSearch.value='';refreshBreakagePicker();}break;}
    case 'signOut':
      if (writes.size||quantityWrites.size) { notify('saving'); break; }
      await db.logout();
      break;
    case 'tab': clearPart(); state.archived=false;state.barCountGroup=false; state.tab = value; saveRoute(); render();if(value==='reports')await refreshReport();break;
    case 'refreshCatalogue': {await refreshConfiguration();if(state.manage){await refreshReport(state.month||state.defaultMonth);if(state.report){const p=state.report.progress;notice.textContent=t('notCounted')+': '+p.missing+' · '+t('zeroConfirmed')+': '+p.zero+' · '+t('notPlanned')+': '+p.notPlanned;notice.hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{notice.hidden=true;},7000);}}break;}
    case 'refreshReport': await refreshReport();break;
    case 'supplierAnalysis': {const report=state.report;if(!state.manage||!report)break;const version=restaurantVersion,request=reportRequest;const older=await db.listLedger(state.rid,priorMonth(report.month));if(version===restaurantVersion&&request===reportRequest&&state.report===report){report.supplierPrices=supplierPrices(report.ledger,older);render();}break;}
    case 'scanInvoiceImage': {const form=dialog.querySelector('form[data-form="invoice"]'),file=photoFile(form?.elements.invoiceImage);if(!file||!state.manage)throw Error('invoiceScanError');const status=form.querySelector('[data-invoice-scan-status]'),button=form.querySelector('[data-action="scanInvoiceImage"]');button.disabled=true;status.textContent=t('loading');try{const raw=await readInvoiceImage(file,n=>{if(form.isConnected)status.textContent=t('loading')+' '+n+'%';});if(form.isConnected&&dialog.open){form.elements.invoiceText.value=raw;status.textContent=t('invoiceScanReady');updateInvoiceHints(form);}}catch{if(form.isConnected)status.textContent=t('invoiceScanError');}finally{button.disabled=false;}break;}
    case 'invoiceHints': {const form=dialog.querySelector('form[data-form="invoice"]');if(form)updateInvoiceHints(form);break;}
    case 'addInvoiceHint': {const [id,code]=JSON.parse(value),form=dialog.querySelector('form[data-form="invoice"]'),list=form?.querySelector('[data-invoice-lines]');if(!list||!state.products.some(p=>p.id===id&&!p.archived))break;let select=[...list.querySelectorAll('select[name^="product_"]')].find(x=>!x.value);if(!select){if(list.children.length>=50)break;const i=Number(list.dataset.next||1);list.insertAdjacentHTML('beforeend',view.invoiceLine(state,i));list.dataset.next=String(i+1);select=list.lastElementChild.querySelector('select[name^="product_"]');}select.value=id;const row=select.closest('[data-line]'),i=row.dataset.line;form.elements['supplier_code_'+i].value=code;invoiceLineState(row);form.elements['qty_'+i].focus();break;}
    case 'matchSupplierCode': {const row=dialog.querySelector('[data-line="'+CSS.escape(value)+'"]');if(row)invoiceLineState(row,true);break;}
    case 'addSupplierCode': {const list=dialog.querySelector('[data-supplier-rows]');if(list&&list.children.length<30){const i=Number(list.dataset.next||0);list.insertAdjacentHTML('beforeend',view.supplierCodeRow(i));list.dataset.next=String(i+1);}break;}
    case 'removeSupplierCode': dialog.querySelector('[data-supplier-row="'+CSS.escape(value)+'"]')?.remove();break;
    case 'openReportPhoto': openReportPhoto(value);break;
    case 'visualScan': openVisual(value);break;
    case 'closeVisual': closeVisual();break;
    case 'clearVisual': state.visualProductId='';state.cataloguePage=0;render();break;
    case 'editReportProduct': {
      if(!state.manage||state.tab!=='reports'||!state.products.some(p=>p.id===value&&!p.archived))throw Error('reportProductUnavailable');
      showDialog('editProduct',value);break;
    }
    case 'reportLocation': state.reportDepartment='';state.reportSection=value;render();break;
    case 'reportFilter': state.reportFilter=value;render();break;
    case 'reportSort': {const table=app.querySelector('#report-detail-table'),left=table?.scrollLeft||0;state.reportSort=nextSort(state.reportSort,value);render();const updated=app.querySelector('#report-detail-table');if(updated){updated.scrollLeft=left;updated.querySelector('[data-action="reportSort"][data-value="'+CSS.escape(value)+'"]')?.focus({preventScroll:true});}break;}
    case 'reportResetFilters': state.reportSection='';state.reportDepartment='';state.reportFilter='all';state.reportCodeFilter='all';state.reportQuery='';state.reportSort={key:'product',direction:'asc'};render();break;
    case 'reportColumnsAll':
    case 'reportColumnsDefault': {const form=dialog.querySelector('form[data-form="reportColumns"]');if(!form)break;const keys=new Set(action==='reportColumnsDefault'?defaultColumns:detailColumns.map(c=>c[0]));for(const box of form.querySelectorAll('input[type=checkbox]'))box.checked=keys.has(box.name.slice(4));break;}
    case 'exportConsumption': exportConsumption();break;
    case 'addInvoiceLine': {const list=dialog.querySelector('[data-invoice-lines]');if(list&&list.children.length<50){list.insertAdjacentHTML('beforeend',view.invoiceLine(state,Number(list.dataset.next||1)));list.dataset.next=String(Number(list.dataset.next||1)+1);}break;}
    case 'removeInvoiceLine': {const list=dialog.querySelector('[data-invoice-lines]');if(list?.children.length>1)list.querySelector('[data-line="'+CSS.escape(value)+'"]')?.remove();break;}
    case 'confirmZero': {if(!state.part||state.part.assignee!==state.user.uid||!['inProgress','recount'].includes(state.part.status)||!state.part.items.some(i=>i.id===value))throw Error('permission');await saveCount(value,0);break;}
    case 'countStep': {
      const [id,delta]=JSON.parse(value);
      if(!state.part||state.part.assignee!==state.user.uid||!['inProgress','recount'].includes(state.part.status)||!state.months.some(m=>m.id===state.month&&m.status==='open')||!state.part.items.some(i=>i.id===id))throw Error('permission');
      const field=app.querySelector('[data-count="'+CSS.escape(id)+'"]');if(!field)return;
      if(field.validity.badInput||!field.checkValidity())throw Error('error');
      const current=field.value===''?undefined:quantity(field.value),next=countStep(current,delta,fbActive());
      if(next===undefined||next===current)return;
      field.value=String(next);
      const prior=writes.get(countKey(id))?.quantity??state.counts.get(id)?.quantity;
      if(next!==prior)saveCount(id,next).catch(()=>{});
      break;
    }
    case 'formQuantityStep': {
      const [name,delta]=JSON.parse(value),form=dialog.querySelector('form[data-form]');
      if(!state.manage||!dialog.open||!form||!((form.dataset.form==='editProduct'&&name==='baseline')||(form.dataset.form==='spot'&&name==='quantity')))throw Error('permission');
      const field=form.elements[name];if(!field||field.validity.badInput||(field.value!==''&&!field.checkValidity()))throw Error('error');
      const current=field.value===''?undefined:quantity(field.value),next=countStep(current,delta,fbActive());
      if(next!==undefined)field.value=String(next);
      break;
    }
    case 'resetDrinks': {
      if(!state.profile?.admin||!fbActive())throw new Error('permission');
      online();
      const rid=state.rid,version=restaurantVersion,account=accountVersion;
      const {plan,backup}=await db.previewDrinksReset(rid);
      if(version!==restaurantVersion||account!==accountVersion)return;
      dialog.innerHTML=`<div class="heading"><h2>${view.text('resetDrinks')}</h2>${view.btn('close','close','','quiet')}</div><p>${view.text('resetDrinksHelp')}</p><p><strong>${plan.length}</strong> ${view.text('savedRecords')}</p><button type="button" data-reset-backup>${view.text('backup')}</button><label class="field"><span>${view.text('resetDrinksType')}</span><input data-reset-word autocomplete="off"></label><button type="button" data-reset-confirm class="primary" disabled>${view.text('resetDrinksArchive')}</button><progress data-reset-progress max="${Math.max(plan.length,1)}" value="0"></progress><p data-reset-status role="status" aria-live="polite"></p>`;
      dialog.showModal();
      const backupButton=dialog.querySelector('[data-reset-backup]'),word=dialog.querySelector('[data-reset-word]'),button=dialog.querySelector('[data-reset-confirm]'),status=dialog.querySelector('[data-reset-status]'),progress=dialog.querySelector('[data-reset-progress]');
      let downloaded=false,running=false;
      const enable=()=>{button.disabled=running||!downloaded||word.value.trim()!=='RESET DRINKS'||!plan.length;};
      word.addEventListener('input',enable);
      backupButton.addEventListener('click',()=>{download(`${rid}-drinks-reset-backup-${new Date().toISOString().slice(0,10)}.json`,JSON.stringify(backup,null,2),'application/json');downloaded=true;enable();});
      button.addEventListener('click',async()=>{
        if(button.disabled||running)return;
        running=true;enable();word.disabled=true;
        try{
          const result=await db.resetDrinksCatalogue(rid,plan,(archived,skipped,done,total)=>{progress.value=done;status.textContent=`${archived}/${total} ${t('resetDrinksArchived')} · ${skipped} ${t('duplicateConflicts')}`;},()=>!dialog.open||version!==restaurantVersion||account!==accountVersion);
          status.textContent=`${result.archived} ${t('resetDrinksArchived')} · ${result.skipped} ${t('duplicateConflicts')}`;
        }catch(error){status.textContent=t('importPartial')+' '+(error.code||error.message||'');}
        finally{if(version===restaurantVersion&&account===accountVersion)await refreshConfiguration().catch(()=>{});}
      });
      break;
    }
    case 'checkDuplicates': {
      if(!state.manage||!fbActive())throw new Error('permission');
      online();
      const rid=state.rid,version=restaurantVersion,account=accountVersion;
      const plan=await db.previewDuplicateStock(rid);
      if(version!==restaurantVersion||account!==accountVersion)return;
      const names=plan.conflicts.slice(0,20).map(row=>view.esc(row.name)).join('<br>');
      dialog.innerHTML=`<div class="heading"><h2>${view.text('checkDuplicates')}</h2>${view.btn('close','close','','quiet')}</div><p>${view.text('duplicateFound')}: <strong>${plan.matches.length}</strong></p><p>${view.text('duplicateConflicts')}: ${plan.conflicts.length}</p>${names?`<p>${names}</p>`:''}<p>${view.text('duplicateSafety')}</p><progress data-clean-progress max="${Math.max(1,plan.matches.length)}" value="0"></progress><p data-clean-status role="status"></p>${plan.matches.length?'<button type="button" data-clean-confirm class="primary">'+view.text('archiveDuplicates')+'</button>':''}`;
      dialog.showModal();
      const button=dialog.querySelector('[data-clean-confirm]');
      if(button)button.addEventListener('click',async()=>{
        if(button.disabled)return;button.disabled=true;
        const status=dialog.querySelector('[data-clean-status]'),progress=dialog.querySelector('[data-clean-progress]');
        try{
          // Rebuild preview to avoid acting on stale data.
          const fresh=await db.previewDuplicateStock(rid);
          const approved=new Set(plan.matches.map(p=>JSON.stringify(p)));
          const eligible=fresh.matches.filter(p=>approved.has(JSON.stringify(p)));
          const result=await db.archiveDuplicateStock(rid,eligible,(archived,changed,done,total)=>{progress.max=Math.max(total,1);progress.value=done;status.textContent=`${archived}/${total} ${t('duplicatesArchived')} · ${changed} ${t('duplicateConflicts')}`;},()=>version!==restaurantVersion||account!==accountVersion||!dialog.open);
          status.textContent=`${result.archived} ${t('duplicatesArchived')} · ${result.changed+plan.matches.length-eligible.length} ${t('duplicateConflicts')}`;
          if(version===restaurantVersion)await refreshConfiguration();
        }catch(error){status.textContent=t('importPartial')+' '+(error.code||error.message||'');if(version===restaurantVersion)await refreshConfiguration().catch(()=>{});}
      });
      break;
    }
    case 'splitEquipment': {if(!state.profile?.admin||fbActive()||equipmentActive())throw Error('permission');online();if(!confirm(t('splitEquipmentConfirm')))break;const rid=state.rid,version=restaurantVersion,account=accountVersion;await db.migrateEquipmentLocations(rid);if(version!==restaurantVersion||account!==accountVersion)return;const profile=await db.loadProfile(state.user);if(version!==restaurantVersion||account!==accountVersion)return;state.profile=profile;state.equipmentFilter='';await refreshConfiguration();notify('splitEquipmentDone');break;}
    case 'equipmentCombined': {if(!state.manage||!equipmentActive())throw Error('permission');state.equipmentFilter='__bar_total__';clearFilters();render();break;}
    case 'exportEquipmentCombined': {if(!state.manage||!equipmentActive())throw Error('permission');const rows=combinedEquipment(state.products,state.productBaselines);const records=rows.map(x=>({...x,section:'Bar inventory total',previous:x.total,bar1:x.values['bar-1'],bar2:x.values['bar-2'],bodega:x.values['bodega-esquina'],combined:x.total,legacyCombined:x.legacy}));download(state.rid+'-equipment-locations.xlsx',makeWorkbook(records,{equipmentCombined:true}),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');break;}
    case 'equipmentFilter': if(!fbActive()){state.equipmentFilter=value;clearFilters();render();}break;
    case 'locationFilter': state.locationFilter=selectedLocation(state.sections,state.products,value);clearFilters();render();break;
    case 'fbCatalogue': state.fbCatalogue=value;clearFilters();render();break;
    case 'fbCountLocation': {if(state.pending||writes.size||quantityWrites.size){notify('saving');break;}const p=state.parts.find(p=>p.id===value);if(p&&fbActive()&&isFoodSection(p.id)===isFoodSection(state.part?.id))selectPart(p);break;}
    case 'cataloguePage': state.cataloguePage=Math.max(0,Number(value)||0);render();document.getElementById('catalogue-results')?.scrollIntoView({block:'start'});break;
    case 'switchInventory': {
      if(writes.size){notify('saving');break;}
      const current=state.profile.restaurants.find(row=>row.id===state.rid);
      const parent=venueId(current);
      const target=inventoryFor(state.profile.restaurants,parent,value);
      if(target){if(target.id!==state.rid)openRestaurant(target.id);break;}
      if(value!=='fb'||!state.profile.admin)throw new Error('inventoryAccess');
      online();
      const equipment=inventoryFor(state.profile.restaurants,parent,'equipment');
      if(!equipment)throw new Error('inventoryAccess');
      if(!confirm(t('createFBConfirm')))break;
      const account=accountVersion, user=state.user, version=restaurantVersion;
      const id=await db.createFBWorkspace(equipment.id);
      if(account!==accountVersion||version!==restaurantVersion)return;
      const profile=await db.loadProfile(user);
      if(account!==accountVersion||version!==restaurantVersion)return;
      state.profile=profile;
      openRestaurant(id);
      notify('saved');
      break;
    }
    case 'retryProfile': if(state.user) await initialiseUser(state.user); break;
    case 'section': {const group=value==='__food_group__'||value==='__beverage_group__'?state.parts.filter(p=>isFoodSection(p.id)===(value==='__food_group__')):null;const part=group?(group.find(p=>p.assignee===state.user.uid&&['inProgress','recount'].includes(p.status))||group[0]):value==='__bar_group__'?state.parts.find(p=>['bar-1','bar-2','bodega-esquina'].includes(p.id)&&p.assignee===state.user.uid&&['inProgress','recount'].includes(p.status))||['bar-1','bar-2','bodega-esquina'].map(id=>state.parts.find(p=>p.id===id)).find(Boolean):state.parts.find(p=>p.id===value);if(part){state.barCountGroup=false;selectPart(part);}break;}
    case 'barCountLocation': {if(state.pending||writes.size||quantityWrites.size){notify('saving');break;}const part=state.parts.find(p=>p.id===value&&['bar-1','bar-2','bodega-esquina'].includes(p.id));if(part&&part.id!==state.part?.id)selectPart(part);break;}
    case 'barCountGroup': state.barCountGroup=false;render();break;
    case 'reportArchive': state.archived=true;state.tab='catalogue';clearFilters();render();break;
    case 'back': if(state.pending||writes.size||quantityWrites.size){notify('saving');break;}state.barCountGroup=false;clearPart(); render(); break;
    case 'takeFormPhoto': takeFormPhoto(value);break;
    case 'close': if(canCloseSpot()){closeCamera();dialog.close();} break;
    case 'stopScan': stopScan(); break;
    case 'useBarcode': finishScan?.(document.querySelector('#manual-barcode')?.value); break;
    case 'clearBarcode': state.barcodeSearch='';state.cataloguePage=0;render({preserveFocus:false});break;
    case 'spotLocation': {const form=spotForm(),d=spotState(form);if(d&&!d.busy){d.section=value;d.category='';d.visual='';delete form.dataset.barcode;form.querySelector('#spot-search').value='';refreshSpotPicker();}break;}
    case 'spotStep': {const [id,delta]=JSON.parse(value),form=spotForm(),d=spotState(form),field=form&&spotField(form,id);if(!d||d.busy||!field||field.validity.badInput||!field.checkValidity())break;const current=field.value===''?undefined:quantity(field.value),next=countStep(current,delta,fbActive());if(next!==undefined){field.value=String(next);setSpotEntry(form,id,field.value);}break;}
    case 'spotZero': {const form=spotForm(),field=form&&spotField(form,value);if(field){field.value='0';setSpotEntry(form,value,'0');}break;}
    case 'clearSpotEntry': {const form=spotForm(),d=spotState(form);if(d&&!d.busy){d.draft.delete(value);refreshSpotPicker();}break;}
    case 'clearSpotBarcode': {const form=spotForm(),d=spotState(form);if(d){delete form.dataset.barcode;d.visual='';refreshSpotPicker();form.querySelector('#spot-search').focus();}break;}
    case 'scan': await scan(value); break;
    case 'lookup': {
      const form = dialog.querySelector('form');
      const barcode = form.elements.barcode.value.trim();
      if (!barcode) { form.elements.barcode.focus(); break; }
      const result = await lookupBarcode(barcode);
      if (result && dialog.contains(form)) form.elements.name.value = result.slice(0,120);
      else if (!result) notify('noMatch');
      break;
    }
    case 'transition':
      if (value !== 'submit' || confirm(t('submitConfirm'))) await transition(value);
      break;
    case 'finalise':
      online();
      if (confirm(t('finalConfirm'))) { await db.finalise(state.rid,state.month); notify('saved'); }
      break;
    case 'toggleArchive': state.archived = !state.archived; clearFilters(); render(); break;
    case 'archive': {
      online();
      const { id, updatedAt, updatedBy, ...fields } = state.products.find(product => product.id === value);
      if (!fields.archived && !confirm(t(fields.masterId?'masterArchiveConfirm':'removeProductConfirm'))) return;
      if(fields.masterId)await db.archiveMasterProduct(state.rid,fields.masterId,!fields.archived);
      else await db.saveProduct(state.rid,id,{ ...fields, archived: !fields.archived });
      await refreshConfiguration();
      break;
    }
    case 'removeStaff':
      online(); await db.saveStaff(state.rid,value,'',null); dialog.close(); await refreshConfiguration(); break;
    case 'backup':
      online(); download(`${state.rid}-backup.json`, JSON.stringify(await db.backup(state.rid),null,2), 'application/json'); break;
    case 'activity': await showActivity(); break;
    case 'exportCsv': exportCsv(); break;
    case 'exportReportPhotos': exportCsv(true); break;
    case 'exportCatalogueCsv': await exportCatalogue(); break;
    case 'exportCataloguePhotos': await exportCatalogue(true); break;
    case 'exportCatalogueExcel': await exportCatalogue('excel'); break;
    case 'exportReportExcel': exportCsv('excel'); break;
    default: showDialog(action,value);
  }
}

async function handleForm(kind, values) {
  if (kind === 'login') {
    try { await db.login(values.email.trim(),values.password); }
    catch { notify('loginError'); }
    return;
  }
  online();
  const rid = state.rid;
  switch (kind) {
    case 'breakage': {if(fbActive())throw Error('permission');const evidence=values.evidence?.size?await compressPhoto(values.evidence):'',fields=breakageRequest(values,breakageItems,evidence);await db.submitBreakage(rid,db.newId(),fields);notify('breakageSubmitted');if(rid===state.rid)await showBreakage();return;}
    case 'session': {
      if (!state.products.some(p=>!p.archived)) throw new Error('catalogueFirst');
      const plans = state.sections.map(part => {
        const items = state.products.filter(product => product.section === part.id && !product.archived).map(
          ({ id, name, category, unit, location = '', barcode = '', photo = '', notes = '' }) => ({ id, name, category, unit, location, barcode, photo, notes }),
        );
        return {
          id: part.id, name: part.name, department: state.departments.find(group => group.id === part.department)?.name || '',
          items,
          starting: Object.fromEntries(items.filter(item => state.productBaselines.has(item.id))
            .map(item => [item.id, state.productBaselines.get(item.id)])),
          ...(fbActive()?{prices:Object.fromEntries(state.products.filter(p=>p.section===part.id&&!p.archived&&typeof p.costPrice==='number').map(p=>[p.id,p.costPrice])),suppliers:Object.fromEntries(state.products.filter(p=>p.section===part.id&&!p.archived&&p.supplier).map(p=>[p.id,p.supplier]))}:{}),
        };
      });
      const populated=plans.filter(part=>part.items.length);
      if (!populated.length) throw new Error('catalogueFirst');
      if (plans.some(part => JSON.stringify(part).length > 850_000) || JSON.stringify(plans).length > 8_000_000) throw new Error('planSize');
      await db.createSession(rid,values.month,populated);
      if (rid === state.rid) openMonth(values.month);
      break;
    }
    case 'assign': await transition('assign',values); return;
    case 'recount': await transition('recount',{ ...values, reason: required(values.reason) }); return;
    case 'correct': await saveCount(values.product,quantity(values.quantity),required(values.reason)); break;
    case 'newRestaurant':
    case 'editRestaurant': {
      const id = values.id || db.newId();
      if(isFB(state.profile.restaurants.find(r=>r.id===id)))throw new Error('permission');
      await db.saveRestaurant(id,required(values.name));
      state.profile = await db.loadProfile(state.user);
      openRestaurant(id);
      break;
    }
    case 'editDepartment': await db.saveConfig(rid,'departments',values.id || db.newId(),{ name:required(values.name) }); break;
    case 'editSection': await db.saveConfig(rid,'sections',values.id || db.newId(),{ name:required(values.name), department:values.department }); break;
    case 'staffDisplayName': {if(!state.profile.admin)throw Error('permission');await db.saveStaffName(rid,required(values.uid),required(values.name));if(rid===state.rid){dialog.close();await refreshConfiguration();if(state.report)await refreshReport(state.reportMonth);}return;}
    case 'editStaff': await db.saveStaff(rid,required(values.uid),required(values.name),values.role); break;
    case 'editProduct': {
      const old = state.products.find(item => item.id === values.id);
      if(values.id&&!old)throw Error('reportProductUnavailable');
      let photo = values.removePhoto ? '' : old?.photo || '';
      if (values.photo?.size) photo = await compressPhoto(values.photo);
      const baseline = values.baseline === '' ? undefined : quantity(values.baseline);
      const fields = { name:required(values.name), category:required(values.category), unit:required(values.unit),
        barcode:values.barcode.trim(), supplierCodes:readMappings(values,required(values.unit)), location:values.location.trim(), section:values.section, photo, notes:(values.notes || '').trim(), ...(old?.countDate ? {countDate:old.countDate} : {}), archived:old?.archived || false };
      if(masterActive()&&(old?.masterId||drinkSections.some(s=>s.id===values.section))){
        if(old?.masterId&&old.section!==values.section)throw new Error('inventoryAccess');
        const {section,location,...shared}=fields;
        await db.saveMasterProduct(rid,old?.masterId||masterId(fields.name),shared,section,baseline,stockNumber(values.costPrice),values.supplier,!old);
      }else{
        if(fbActive()||values.costPrice!==undefined)Object.assign(fields,fbFields({supplier:values.supplier,cost_price:values.costPrice,notes:values.notes},old));
        await db.saveProduct(rid,values.id || db.newId(),fields,baseline);
      }
      for(const key of Object.keys(values).filter(k=>k.startsWith('target_id_'))){const p=state.products.find(p=>p.id===values[key]);const raw=values[key.replace('target_id_','target_value_')];if(p&&raw!==undefined&&String(raw).trim()!=='')await db.saveParLevel(rid,p.id,quantity(raw),fields.unit);}
      break;
    }
    case 'camdenImport': {
      if(equipmentActive())throw Error('equipmentMasterImport');
      if (!state.profile?.admin || isFB(state.profile.restaurants.find(r=>r.id===state.rid))) throw new Error('permission');
      let pack;
      try { pack = await readCamden(values.sheet); } catch { throw new Error('importInvalid'); }
      const existing = state.profile.restaurants.find(r => !isFB(r) && r.name.trim().toLowerCase() === 'mestizo camden');
      const target = existing?.id || 'mestizo-camden';
      if (existing && (await db.listRestaurant(target,'sessions')).some(s=>s.status==='open')) throw new Error('camdenOpenSession');
      if (!confirm(`${t('camdenReplaceConfirm')} (${pack.rows.length})`)) return;
      // Remove unrelated catalogue records only after importing the replacement. Keep historical sessions and snapshots.
      try {
        if (!existing || existing.name !== 'Mestizo Camden') await db.saveRestaurant(target,'Mestizo Camden');
        const [oldDepartments,oldSections,oldProducts,oldBaselines] = await Promise.all(['departments','sections','products','baselines'].map(group=>db.listRestaurant(target,group)));
        const activeIds = new Set(pack.sections.map(s=>s.id));
        for (const section of pack.sections) {
          await db.saveConfig(target,'departments',section.id,{name:section.name,archived:false});
          await db.saveConfig(target,'sections',section.id,{name:section.name,department:section.id,archived:false});
        }
        const existingBaseline = new Map(oldBaselines.map(b=>[b.id,b.quantity]));
        // Retry a partial import without resetting any updated starting quantities on an already imported product.
        const importedIds = new Set(oldProducts.filter(p=>p.countDate===pack.countDate && !p.archived).map(p=>p.id));
        for (const row of pack.rows) if (!importedIds.has(row.id) || !existingBaseline.has(row.id)) await db.saveProduct(target,row.id,row.fields,row.baseline);
        const keep = new Set(pack.rows.map(row=>row.id));
        const obsolete = [
          ...oldProducts.filter(p=>!keep.has(p.id)).map(p=>['products',p.id]),
          ...oldBaselines.filter(b=>!keep.has(b.id)).map(b=>['baselines',b.id]),
          ...oldSections.filter(s=>!activeIds.has(s.id)).map(s=>['sections',s.id]),
          ...oldDepartments.filter(d=>!activeIds.has(d.id)).map(d=>['departments',d.id]),
        ];
        if (obsolete.length) await db.removeCamdenCatalogue(target,obsolete);
      } catch { await refreshConfiguration(); throw new Error('importPartial'); }
      state.profile = await db.loadProfile(state.user);
      openRestaurant(target);
      state.tab = 'catalogue'; saveRoute();
      break;
    }
    case 'import': {
      if(fbActive()&&values.fbImportKind==='food'){
        if(!state.manage)throw Error('permission');const status=dialog.querySelector('[data-import-status]'),progress=dialog.querySelector('[data-import-progress]');let rows;try{rows=await parseFoodFile(values.sheet);}catch{status.textContent=t('foodImportInvalid');return;}
        if(!confirm(t('foodImportConfirm')+' ('+rows.length+')'))return;
        const version=restaurantVersion,account=accountVersion;progress.hidden=false;progress.max=rows.length;progress.value=0;
        try{const [sections,depts,products]=await Promise.all(['sections','departments','products'].map(k=>db.listRestaurantConfirmed(rid,k)));if(!depts.some(d=>d.id==='food'))await db.saveConfig(rid,'departments','food',{name:'Food',archived:false});for(const area of foodAreas){const old=sections.find(p=>p.id===area.id);if(old&&(old.archived||old.department!=='food'))throw Error('foodImportInvalid');if(!old)await db.saveConfig(rid,'sections',area.id,{name:area.name,department:'food',archived:false});}const existing=new Set(products.map(p=>p.id));const fresh=rows.filter(p=>!existing.has(p.id)&&!products.some(x=>isFoodSection(x.section)&&x.name.trim().toLowerCase()===p.fields.name.trim().toLowerCase()));await db.importProducts(rid,fresh,done=>{progress.value=done+rows.length-fresh.length;status.textContent=progress.value+'/'+rows.length;},()=>version!==restaurantVersion||account!==accountVersion||!dialog.open,true);if(version!==restaurantVersion||account!==accountVersion)return;const confirmed=await db.listRestaurantConfirmed(rid,'products');const found=rows.filter(p=>confirmed.some(x=>!x.archived&&isFoodSection(x.section)&&x.name.trim().toLowerCase()===p.fields.name.trim().toLowerCase())).length;status.textContent=t('importFinished')+' '+found+'/'+rows.length;progress.value=found;state.fbCatalogue='food';await refreshConfiguration();}catch(e){status.textContent=t('importPartial')+' '+(e.code||e.message);if(state.rid===rid)await refreshConfiguration().catch(()=>{});}return;
      }
      if(fbActive()){
        const status=dialog.querySelector('[data-import-status]'),progress=dialog.querySelector('[data-import-progress]');
        let rows;try{rows=await parseMasterFile(values.sheet);}catch{status.textContent=t('masterImportInvalid');return;}
        if(!confirm(t('masterImportConfirm')+' ('+rows.length+')'))return;
        const version=restaurantVersion,account=accountVersion;
        progress.hidden=false;progress.max=rows.length;progress.value=0;status.textContent=t('importPreparing');
        try{
          await db.prepareMasterWorkspace(rid);
          const profile=await db.loadProfile(state.user);
          if(version!==restaurantVersion||account!==accountVersion||!dialog.open)return;
          state.profile=profile;
          const result=await db.importMasterProducts(rid,rows,(added,skipped,done,total)=>{progress.value=done;status.textContent=done+'/'+total+' · '+t('importSkipped')+' '+skipped;},()=>version!==restaurantVersion||account!==accountVersion||!dialog.open);
          const confirmed=await db.listRestaurantConfirmed(rid,'products');
          const names=new Set(confirmed.filter(p=>p.stockModel==='master-v1'&&!p.archived).map(p=>p.name.trim().normalize('NFKC').toLowerCase()));
          const visible=rows.filter(r=>names.has(r.fields.name.trim().normalize('NFKC').toLowerCase())).length;
          progress.value=visible;
          status.textContent=t(visible===rows.length?'masterVerified':'masterIncomplete')+' '+visible+'/'+rows.length+' · '+t('importSkipped')+' '+result.skipped;
          if(version===restaurantVersion){state.locationFilter='';await refreshConfiguration();}
          return; // Keep the result visible; close explicitly after verification.
        }catch(error){const detail=String(error.message||error.code||'unknown');const [key,...rest]=detail.split(': ');status.textContent=t('importPartial')+' '+(t(key)!==key?t(key)+(rest.length?' ('+rest.join(': ')+')':''):error.code||detail);if(version===restaurantVersion)await refreshConfiguration().catch(()=>{});return;}
      }
      let rows;
      const fb=fbActive();
      const progress=dialog.querySelector('[data-import-progress]');
      const status=dialog.querySelector('[data-import-status]');
      const resume=Boolean(values.resume);
      let saved=0, skipped=0, total=0, finished=false;
      const update=(message)=>{if(status)status.textContent=message;if(progress){progress.max=Math.max(total,1);progress.value=saved+skipped;}};
      try {
        const proposed=fb?[...state.sections,...drinkSections.filter(d=>!state.sections.some(s=>s.name.toLowerCase()===d.name.toLowerCase()))]:state.sections;
        rows=await parseInventory(values.sheet,proposed,state.products,values.defaultSection,fb);
        if(equipmentActive()&&rows.some(r=>barIds.includes(r.fields.section)))throw Error('equipmentMasterImport');
      }
      catch (error) { throw new Error(error.message==='equipmentMasterImport'?'equipmentMasterImport':'importInvalid'); }
      if (!confirm(`${t('importConfirm')} (${rows.length})`)) return;
      total=rows.length;
      const activeAccount=accountVersion, activeRestaurant=restaurantVersion;
      let cancelled=false;
      const stop=dialog.querySelector('[data-import-stop]');
      const cancel=()=>{cancelled=true; if(stop)stop.disabled=true;update(t('importStopping'));};
      if(stop){stop.hidden=false;stop.addEventListener('click',cancel);}
      if(progress)progress.hidden=false;
      update(t('importPreparing'));
      try {
        if(fb){
          const sections=await db.ensureDrinkSections(rid);
          const products=await db.listRestaurantConfirmed(rid,'products');
          rows=await parseInventory(values.sheet,sections,products,values.defaultSection,true);
          if(resume){const ids=new Set(products.map(p=>p.id));rows=rows.filter(r=>!ids.has(r.id));skipped=total-rows.length;}
        }
        update(`${t('importProgress')} ${saved+skipped}/${total} · ${t('importSkipped')} ${skipped}`);
        await db.importProducts(rid,rows,(done)=>{saved=done;update(`${t('importProgress')} ${saved+skipped}/${total} · ${t('importSkipped')} ${skipped}`);},()=>cancelled||activeAccount!==accountVersion||activeRestaurant!==restaurantVersion,fb&&resume);
        finished=true;
        update(`${t('importFinished')} ${saved+skipped}/${total}`);
        if(fb&&state.rid===rid)state.locationFilter='';
      }
      catch(error){
        update(`${t('importPartial')} (${saved+skipped}/${total}) — ${error.code||error.message||'unknown'}`);
        if(state.rid===rid)await refreshConfiguration().catch(()=>{});
        return;
      }finally{if(stop){stop.removeEventListener('click',cancel);stop.hidden=true;stop.disabled=false;}}
      if(!finished)return;
      break;
    }
    case 'parLevel': {if(!state.manage)throw Error('permission');const item=state.products.find(p=>p.id===values.product&&!p.archived);if(!item)throw Error('analysisInvalid');const level=Number(values.level);if(!String(values.level).trim()||!Number.isFinite(level)||level<0||level>1000000)throw Error('analysisInvalid');await db.saveParLevel(rid,item.id,level,item.unit);if(rid===state.rid){dialog.close();await refreshReport();}return;}
    case 'monthlyGP': {if(!state.manage||!fbActive()||!validMonth(values.month)||!values.confirmed)throw Error('analysisInvalid');const purchases=Number(values.purchases);if(!String(values.purchases).trim()||!Number.isFinite(purchases)||Math.abs(purchases)>1000000000)throw Error('analysisInvalid');const fields={opening:amount(values.opening),purchases:Math.round(purchases*100)/100,closing:amount(values.closing),sales:amount(values.sales),confirmed:true};if(!grossProfit(fields))throw Error('analysisInvalid');await db.saveMonthlyGP(rid,values.month,fields);if(rid===state.rid){dialog.close();await refreshReport(values.month);}return;}
    case 'invoice':
    case 'movement':
    case 'spot': {if(!state.manage)throw Error('permission');const entry=ledgerEntry(values,state.products),version=restaurantVersion,account=accountVersion;if(!confirm(t('ledgerConfirm')))return;await db.saveLedger(rid,entry.id||db.newId(),entry.fields);if(version!==restaurantVersion||account!==accountVersion)return;if(dialog.open)dialog.close();notify('saved');await refreshReport(entry.fields.month);return;}
    case 'reportColumns': {if(!state.manage)return;state.reportColumns=saveColumns(localStorage,state.user?.uid,state.rid,detailColumns.map(c=>c[0]).filter(k=>values['col_'+k]));dialog.close();render();return;}
    case 'report': {state.reportFilter='all';await refreshReport(values.month);return;}
    default: return;
  }
  if (dialog.open) dialog.close();
  await refreshConfiguration();
  notify('saved');
}
function required(value) {
  const clean = value.trim();
  if (!clean) throw new Error('error');
  return clean;
}

// Keep the typed count in place while tapping its adjacent step buttons.
document.addEventListener('pointerdown',event=>{if(event.target.closest('button[data-action="countStep"]'))event.preventDefault();});
document.addEventListener('click', async event => {
  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  button.disabled = true;
  try { await handleAction(button.dataset.action,button.dataset.value); }
  catch (error) { showError(error); }
  finally { button.disabled = false; }
});
document.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  const button = form.querySelector('button[type=submit]');
  if (button?.disabled) return;
  if(form.dataset.form==='spot'){try{await saveSpotCounts(form);}catch(error){showError(error);}return;}
  if (button) button.disabled = true;
  try {const values=Object.fromEntries(new FormData(form));if(form.dataset.form==='editProduct'&&photoFile(form.elements.photo))values.photo=photoFile(form.elements.photo);if(form.dataset.form==='breakage'&&photoFile(form.elements.evidence))values.evidence=photoFile(form.elements.evidence);await handleForm(form.dataset.form,values); }
  catch (error) { showError(error); }
  finally { if (button) button.disabled = false; }
});
document.addEventListener('keydown', event => {
  if(event.key==='Enter'&&event.target.dataset.spotCount){event.preventDefault();event.target.blur();return;}
  if (event.key === 'Enter' && event.target.dataset.count) {
    event.preventDefault();
    event.target.blur();
  }
});
document.addEventListener('input', event => {
  if(event.target.name==='breakageSearch'){const form=breakageForm();if(form){delete form.dataset.barcode;delete form.dataset.visual;refreshBreakagePicker();}return;}
  if(event.target.closest('form[data-form="invoice"] [data-line]')&&/^(qty_|cost_)/.test(event.target.name)){invoiceLineState(event.target.closest('[data-line]'));return;}
  if(event.target.id==='report-search'){state.reportQuery=event.target.value;render();return;}
  if(event.target.dataset.spotCount){setSpotEntry(event.target.form,event.target.dataset.spotCount,event.target.value,event.target.validity.badInput||!event.target.checkValidity());return;}
  if(event.target.id==='spot-search'){const form=spotForm(),d=spotState(form);if(d){delete form.dataset.barcode;d.visual='';refreshSpotPicker();}return;}
  if (event.target.id !== 'search') return;
  state.search = event.target.value;
  state.barcodeSearch='';state.visualProductId='';
  state.cataloguePage=0;
  render();
});
document.addEventListener('change', async event => {
  const field = event.target;
  try {
    if(field.type==='file'&&['photo','label','invoiceImage','evidence'].includes(field.name)&&field.form){if(field.files?.[0]){capturedFiles.delete(field);previewSelectedPhoto(field,field.files[0]);if(field.name==='label')await readLabelIntoForm(field,field.files[0]);}return;}
    if(field.form?.dataset.form==='breakage'&&['breakageLocation','product'].includes(field.name)){if(field.name==='breakageLocation'){delete field.form.dataset.barcode;delete field.form.dataset.visual;}refreshBreakagePicker();return;}
    const invoice=field.closest('form[data-form="invoice"]');if(invoice){const row=field.closest('[data-line]');if(row){invoiceLineState(row,field.name.startsWith('supplier_code_'));return;}if(['supplier','invoiceLocation'].includes(field.name)){for(const r of invoice.querySelectorAll('[data-line]'))invoiceLineState(r,true);if(invoice.elements.invoiceText.value)updateInvoiceHints(invoice);return;}}
    if(field.id==='spot-category'||field.id==='spot-status-filter'){const form=spotForm(),d=spotState(form);if(d){if(field.id==='spot-category')d.category=field.value;refreshSpotPicker();}return;}
    if (field.dataset.count) {
      if (field.value === '' || !field.checkValidity()) {
        field.value = state.counts.get(field.dataset.count)?.quantity ?? '';
        return;
      }
      const id=field.dataset.count,next=quantity(field.value),prior=writes.get(countKey(id))?.quantity??state.counts.get(id)?.quantity;
      if(next!==prior)saveCount(id,next).catch(()=>{});
      return;
    }
    switch (field.id) {
      case 'report-department': state.reportDepartment=field.value;state.reportSection='';render();return;
      case 'report-section': state.reportSection=field.value;render();return;
      case 'report-code-filter': state.reportCodeFilter=codeFilters.includes(field.value)?field.value:'all';render();return;
      case 'language':
        setLanguage(field.value);
        render();
        if (state.user) db.saveLanguage(language()).catch(showError);
        return;
      case 'restaurant': {
        if(writes.size){notify('saving');render();return;}
        const current=state.profile.restaurants.find(row=>row.id===state.rid);
        const next=venueWorkspace(state.profile.restaurants,field.value,isFB(current)?'fb':'equipment');
        if(next)openRestaurant(next.id);
        return;
      }
      case 'month': openMonth(field.value); return;
      case 'category': state.category = field.value; state.cataloguePage=0; render(); return;
    }
    if (field.name === 'label' && field.files?.[0]) {
      notify('loading');
      const form = field.form;
      const label = await readLabel(field.files[0]);
      if (!label) throw new Error('ocrError');
      if (dialog.contains(form)) form.elements.name.value = label;
      notify('saved');
    }
  } catch (error) { showError(field.name === 'label' ? new Error('ocrError') : error); }
});
window.addEventListener('online', () => { if(state.profileError && state.user) initialiseUser(state.user); else if(state.manage) refreshConfiguration().catch(showError); else render(); });
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&navigator.onLine&&state.manage&&!dialog.open&&!state.configLoading&&state.tab==='catalogue')refreshConfiguration().catch(showError);});
window.addEventListener('offline', () => render());
dialog.addEventListener('cancel',event=>{if(!canCloseSpot())event.preventDefault();});
dialog.addEventListener('close', stopScan);
setLanguage(language());
render();
async function initialiseUser(user) {
  const version = ++accountVersion;
  clearRestaurant();
  if (dialog.open) dialog.close();
  state.user = user;
  state.profile = null;
  state.profileError='';
  state.loading = Boolean(user);
  render();
  if (!user) return;
  try {
    const profile = await db.loadProfile(user);
    if (version !== accountVersion) return;
    state.profile = profile;
    if (profile.language) setLanguage(profile.language);
    state.loading = false;
    openRestaurant(preferredRestaurant(profile.restaurants,savedRoute().rid));
  } catch (error) {
    if (version !== accountVersion) return;
    state.loading = false;
    state.profileError=error.code||'unknown';
    render();
    showError(error);
  }
}
if(db.configured)db.observeUser(initialiseUser);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(registration=>{
    if(navigator.onLine)registration.update().catch(()=>{});
    document.addEventListener('visibilitychange',()=>{
      if(document.visibilityState==='visible'&&navigator.onLine)registration.update().catch(()=>{});
    });
  }).catch(()=>{});
}
