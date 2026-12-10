import { t, language } from './i18n.js';
import { catalogueGroups, equipmentTabs, selectedEquipment, equipmentMatches } from './catalogue-display.js';
import { isFB, venueId, venueChoices, inventoryFor } from './inventory-workspaces.js';
import { locationTabs, valueOf, stockTotals, selectedLocation, stockPage, stockValues } from './fb-stock.js';
import { masterMode, masterCount } from './master-stock.js';
import {equipmentMode,barIds,combinedEquipment} from './equipment-locations.js';
import { MAX_STOCK } from './quick-quantity.js';
import { matchesSearch } from './barcode-search.js';
import { columns as detailColumns, normalize as normalizeColumns, numberedColumns } from './report-columns.js';
import { attachCodes, matchesCodeFilter, codeFilters, codeSummary } from './report-codes.js';
import { sortReportRows, matchesReportQuery } from './report-sort.js';
import { displayName, countScope, sectionChoices } from './report-staff.js';
import {reasons,validEvidence} from './breakage.js';
import {reportSelection,reportLocations,reportProgressRows} from './unified-report.js';
import {foodIds,isFoodSection} from './food-stock.js';

export const esc = value => String(value ?? '').replace(/[&<>"']/g, match => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[match]);
export const text = key => esc(t(key));
export const opts = (rows, current, field = 'name') => rows.map(row =>
  `<option value="${esc(row.id)}"${row.id === current ? ' selected' : ''}>${esc(row[field])}</option>`).join('');
export const btn = (key, act = key, value = '', style = '') =>
  `<button type="button" class="${style}" data-action="${act}" data-value="${esc(value)}">${text(key)}</button>`;
export const field = (key, input) => `<label class="field"><span>${text(key)}</span>${input}</label>`;
export const input = (name, value = '', attributes = '') =>
  `<input name="${name}" value="${esc(value)}" ${attributes}>`;
export const empty = key => `<p class="empty">${text(key)}</p>`;
const submit = (key = 'save') => `<button class="primary" type="submit">${text(key)}</button>`;
const heading = (key, extra = '') => `<div class="heading"><h1>${text(key)}</h1>${extra}</div>`;
const languageSelect = () => `<select id="language" aria-label="${text('language')}">${opts([
  { id: 'en', name: 'English' }, { id: 'es', name: 'Español' }, { id: 'ne', name: 'नेपाली' },
], language())}</select>`;
const badge = status => `<span class="badge ${esc(status)}">${text(status)}</span>`;
const photo = item => item.photo && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(item.photo)
  ? `<img src="${esc(item.photo)}" alt="" loading="lazy">`
  : `<div class="photo-placeholder"><span>${text('noPhoto')}</span></div>`;
const measure = value => value === undefined ? text('uncounted') : esc(new Intl.NumberFormat(language()).format(value));
const form = (name, content) => `<form data-form="${name}" class="form">${content}</form>`;
const sectionLabel = (section, staff, user) => section.assignee === user ? text('yours')
  : section.assignee ? esc(staff.find(person => person.id === section.assignee)?.name || section.assignee) : text('available');
const monthName = month => new Intl.DateTimeFormat(language(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
const status = () => `<span class="connection ${navigator.onLine ? 'online' : 'offline'}">${text(navigator.onLine ? 'online' : 'offline')}</span>`;

export function shell(s, content) {
  const rows=s.profile?.restaurants||[], current=rows.find(r=>r.id===s.rid), parent=venueId(current);
  const canSelect=type=>Boolean(inventoryFor(rows,parent,type)||(type==='fb'&&s.profile?.admin&&current&&!isFB(current)));
  const inventoryTabs=s.rid?`<nav class="inventory-tabs" aria-label="${text('inventoryType')}">${['equipment','fb'].filter(canSelect).map(type=>
    `<button type="button" data-action="switchInventory" data-value="${type}" ${(isFB(current)?'fb':'equipment')===type?'aria-current="page"':''}>${text(type==='fb'?'fbStock':'equipmentStock')}</button>`).join('')}</nav>`:'';
  return `<header class="masthead"><div class="mast-inner">
    <div class="brand"><img src="/icon-192.webp" alt=""><span>${text('brand')}</span></div>
    <div class="utility">${status()}${languageSelect()}${s.user ? btn('signOut', 'signOut', '', 'quiet') : ''}</div>
    </div></header>${s.user && s.profile ? `<div class="workspace">
    ${s.profile.restaurants.length ? `<select id="restaurant" aria-label="${text('restaurant')}">${opts(venueChoices(rows), parent)}</select>` : ''}
    ${s.profile.admin&&!s.rid?btn('newRestaurant','newRestaurant','','primary'):''}
    ${inventoryTabs}
    ${s.rid&&!isFB(current)?btn('breakageRegister','breakage','','primary'):''}
    ${s.rid ? `<nav aria-label="${text('dashboard')}">${(s.manage ? ['dashboard','catalogue','reports','settings'] : ['dashboard']).map(key =>
      `<button type="button" data-action="tab" data-value="${key}" ${s.tab === key ? 'aria-current="page"' : ''}>${text(key)}</button>`).join('')}</nav>` : ''}
    </div>` : ''}<main id="main">${content}</main>`;
}
export function loginView(configured) {
  return `<section class="auth card"><img class="auth-icon" src="/icon-192.webp" alt="">
    <h1>${text('brand')}</h1>${configured ? form('login',
      field('email', input('email', '', 'type="email" autocomplete="username" required'))
      + field('password', input('password', '', 'type="password" autocomplete="current-password" required'))
      + submit('signIn')) : empty('firebaseSetup')}</section>`;
}
export function dashboard(s) {
  const monthly = s.months.find(month => month.id === s.month);
  const monthPicker = monthly ? `<select id="month" aria-label="${text('month')}">${opts(
    s.months.map(month => ({ ...month, name: monthName(month.id) })), s.month,
  )}</select>` : '';
  const newMonth = s.manage && s.products.some(p=>!p.archived) ? form('session', `<div class="inline">${field('month', input('month', s.defaultMonth, 'type="month" required'))}${submit('createMonth')}</div>`) : '';
  if (!monthly) return heading('dashboard',s.manage?btn('spot','spot','','primary'):'') + (s.manage && !s.products.some(p=>!p.archived) ? `<p>${text('catalogueFirst')}</p>${s.profile.admin && !isFB(s.profile.restaurants.find(r=>r.id===s.rid)) ? btn('camdenImport','camdenImport','','primary') : ''}${btn('catalogue','tab','catalogue')}` : newMonth) + empty('noSessions');
  if (s.part) return countView(s, monthly);
  const progress = Math.round(monthly.approvalCount * 100 / monthly.required.length);
  const fb=isFB(s.profile.restaurants.find(r=>r.id===s.rid));
  const group=(id,name,parts)=>({id,name,department:'',items:parts.flatMap(p=>p.items),status:parts.every(p=>p.status==='approved')?'approved':parts.some(p=>p.status!=='notStarted')?'inProgress':'notStarted'});
  const fbGroups=[['__food_group__','foodInventory',s.parts.filter(p=>isFoodSection(p.id))],['__beverage_group__','beverageInventory',s.parts.filter(p=>!isFoodSection(p.id))]].filter(x=>x[2].length).map(([id,name,parts])=>group(id,t(name),parts));
  return heading('dashboard', monthPicker+(s.manage?btn('spot','spot','','primary'):'')) + `<section class="card summary"><div><span>${monthName(monthly.id)}</span>
    <strong>${monthly.approvalCount} / ${monthly.required.length} <small>${text('sectionsApproved')}</small></strong></div>
    ${badge(monthly.status)}<progress max="100" value="${progress}" aria-label="${text('completion')}"></progress></section>
    ${s.manage && monthly.status === 'open' && progress === 100 ? btn('finalise', 'finalise', '', 'primary') : ''}
    <div class="cards">${(fb?fbGroups:equipmentMode(s.profile.restaurants.find(r=>r.id===s.rid))&&!s.barCountGroup?[...s.parts.filter(p=>!barIds.includes(p.id)),{id:"__bar_group__",name:t("barwareCount"),department:"",status:s.parts.filter(p=>barIds.includes(p.id)).every(p=>p.status==="approved")?"approved":s.parts.some(p=>barIds.includes(p.id)&&p.status!=="notStarted")?"inProgress":"notStarted",items:[]}]:s.barCountGroup?s.parts.filter(p=>barIds.includes(p.id)):s.parts).map(part => `<article class="card section-card">
      ${equipmentMode(s.profile.restaurants.find(r=>r.id===s.rid))?"":`<span class="eyebrow">${esc(part.department)}</span>`}<h2>${esc(part.id==="__bar_group__"?part.name:equipmentMode(s.profile.restaurants.find(r=>r.id===s.rid))&&/kitchen inventory/i.test(part.name)?t("kitchenwareCount"):part.name)}</h2>${badge(part.status)}
      <p>${part.id==='__food_group__'?s.parts.filter(p=>isFoodSection(p.id)).map(p=>esc(p.name)).join(' · '):part.id==='__beverage_group__'?s.parts.filter(p=>!isFoodSection(p.id)).map(p=>esc(p.name)).join(' · '):part.id==="__bar_group__"?"Bar 1 · Bar 2 · Bodega Esquina":sectionLabel(part,s.staff,s.user.uid)+" · "+part.items.length+" "+text("product")}</p>
      ${btn('view', 'section', part.id, 'primary')}</article>`).join('')}</div>
    ${s.barCountGroup?btn('back','barCountGroup',''):''}${s.parts.length ? '' : empty('noSections')}${newMonth}`;
}
// All quantity buttons are inside a count or an explicit edit form, never Catalogue.
function photoInput(key,name){return `<div class="photo-input"><span class="photo-input-label">${text(key)}</span><div class="actions">${btn('visualCapture','takeFormPhoto',name,'primary')}</div><label class="field"><span>${text('galleryPhoto')}</span><input name="${name}" type="file" accept="image/*"></label><img data-photo-preview="${name}" hidden alt="" loading="lazy"><small data-photo-selected="${name}" role="status"></small></div>`;}
function countStepper(markup,fractional,action,target){
 const button=(delta,label,key)=>`<button type="button" class="${delta>0?'primary':''}" data-action="${action}" data-value="${esc(JSON.stringify([target,delta]))}" aria-label="${text(key)}" title="${text(key)}">${label}</button>`;
 return `<div class="count-stepper"><div class="count-stepper-main">${button(-1,'−','quantityMinus')}${markup}${button(1,'+','quantityPlus')}</div>${fractional?`<div class="count-stepper-fraction">${button(-.5,'− 0.5','quantityMinusHalf')}${button(.5,'+ 0.5','quantityPlusHalf')}</div>`:''}</div>`;
}
function countView(s, monthly) {
  const part = s.part;
  const active = monthly.status==='open' && ['inProgress', 'recount'].includes(part.status) && part.assignee === s.user.uid;
  const fractional=isFB(s.profile.restaurants.find(r=>r.id===s.rid));
  const fbParts=fractional?s.parts.filter(p=>isFoodSection(p.id)===isFoodSection(part.id)):[];
  const managerReview = s.manage && monthly.status === 'open' && part.status === 'underReview';
  const showCounts = s.manage || (part.assignee === s.user.uid && ['inProgress','recount','submitted','underReview'].includes(part.status));
  const total = part.items.filter(item => s.counts.has(item.id)).length;
  const items = part.items.filter(item => (!s.visualProductId||item.id===s.visualProductId)&&matches(item, s.search,s.barcodeSearch) && (!s.category || s.category === item.category));
  const staffOpts = opts(s.staff, part.assignee);
  const expected = `<input type="hidden" name="expectedStatus" value="${esc(part.status)}"><input type="hidden" name="expectedRound" value="${esc(part.round)}">`;
  return `${btn('back', 'back', '', 'quiet')}<div class="heading"><div><div class="eyebrow">${esc(part.department)}</div><h1>${barIds.includes(part.id)&&equipmentMode(s.profile.restaurants.find(r=>r.id===s.rid))?text("barwareCount"):esc(part.name)}</h1></div>${badge(part.status)}</div>
  ${barIds.includes(part.id)&&equipmentMode(s.profile.restaurants.find(r=>r.id===s.rid))?`<nav class="location-tabs equipment-tabs" aria-label="${text("location")}">${barIds.map(id=>s.parts.find(p=>p.id===id)).filter(Boolean).map(p=>`<button type="button" data-action="barCountLocation" data-value="${esc(p.id)}" ${p.id===part.id?'aria-current="page"':''}><span>${esc(p.name)}</span><strong>${text(p.status)}</strong></button>`).join("")}</nav>`:""}
  ${fractional?`<nav class="location-tabs equipment-tabs">${fbParts.map(p=>`<button type="button" data-action="fbCountLocation" data-value="${esc(p.id)}" ${p.id===part.id?'aria-current="page"':''}>${esc(p.name)}<strong>${text(p.status)}</strong></button>`).join('')}</nav>`:''}
  <div class="card summary"><div><span>${sectionLabel(part, s.staff, s.user.uid)}</span>
    ${showCounts ? `<strong>${total} / ${part.items.length} <small>${text('counted')}</small></strong>` : ''}
    ${part.reason ? `<p>${text('reason')} · ${esc(part.reason)}</p>` : ''}</div>
    ${showCounts ? `<span id="sync-status" class="badge">${text(s.pending ? 'saving' : 'synced')}</span>
    <progress value="${total}" max="${Math.max(1,part.items.length)}" aria-label="${text('completion')}"></progress>` : ''}
  </div>
  ${monthly.status === 'open' ? `<div class="actions">
    ${part.status === 'notStarted' && (!part.assignee || part.assignee === s.user.uid) ? btn('start', 'transition', 'start', 'primary') : ''}
    ${active ? btn('submit', 'transition', 'submit', 'primary') : ''}
    ${s.manage && part.status === 'submitted' ? btn('review', 'transition', 'review', 'primary') : ''}
    ${managerReview ? btn('approve', 'transition', 'approve', 'primary') : ''}
    </div>
    ${s.manage && part.status === 'notStarted' ? form('assign', `<div class="inline">${expected}
      ${field('assignee', `<select name="assignee"><option value="">${text('available')}</option>${staffOpts}</select>`)}${submit('assign')}</div>`) : ''}
    ${s.manage && ['inProgress','submitted','underReview','recount'].includes(part.status) ? `<details class="card"><summary>${text('requestRecount')}</summary>
      ${form('recount', expected + field('assignee', `<select name="assignee" required><option value="">${text('choose')}</option>${staffOpts}</select>`)
      + field('reason', input('reason', '', 'required maxlength="1000"')) + submit('requestRecount'))}</details>` : ''}
    ` : ''}
  ${showCounts ? `${filters(s, part.items, true)}<div class="product-grid">${items.map(item => {
    const row = s.counts.get(item.id);
    const previous = s.manage ? s.previous?.bySection[part.id]?.[item.id] ?? s.baselines.get(item.id) : undefined;
    return `<article class="card product"><div class="product-image">${photo(item)}</div><div class="product-body">
      <div class="eyebrow">${esc(item.category)}</div><h2>${esc(item.name)}</h2>
      <p>${[item.location,item.unit,item.barcode].filter(Boolean).map(esc).join(' · ')}</p>
      ${item.notes ? `<p>${text('notes')}: ${esc(item.notes)}</p>` : ''}
      ${s.manage ? `<dl class="metrics"><div><dt>${text('previous')}</dt><dd>${measure(previous)}</dd></div>
      <div><dt>${text('difference')}</dt><dd>${row && previous !== undefined ? measure(row.quantity - previous) : '—'}</dd></div></dl>` : ''}
      ${active ? `<div class="count-entry"><span>${text('nextCount')}</span>${countStepper(`<input aria-label="${text('nextCount')}: ${esc(item.name)}" data-count="${esc(item.id)}" type="number" min="0" max="${MAX_STOCK}" step="any" inputmode="decimal" placeholder="${text('uncounted')}" value="${esc(row?.quantity)}">`,fractional,'countStep',item.id)}</div>`
      : `<p><strong>${measure(row?.quantity)}</strong></p>`}
      ${row?`<p class="count-mark ${row.quantity===0?'zero':'done'}">✓ ${text(row.quantity===0?'zeroConfirmed':'countConfirmed')}</p>`:`<p class="count-mark missed">${text('notCounted')}</p>`}
      ${active?btn('confirmZero','confirmZero',item.id):''}
      ${managerReview ? btn('correct', 'correct', item.id, 'quiet') : ''}
      </div></article>`;
  }).join('')}</div>${items.length ? '' : empty(s.barcodeSearch?'barcodeNotFound':'noProducts')}` : ''}`;
}
export const matches = matchesSearch;
function filters(s, list, scanner) {
  const categories = [...new Set(list.map(item => item.category).filter(Boolean))].sort();
  return `<div class="filters barcode-filters"><input id="search" type="search" aria-label="${text('searchName')}" placeholder="${text('searchName')}" value="${esc(s.search)}">
    ${scanner?`<button type="button" class="barcode-scan" data-action="scan" data-value="search"><svg aria-hidden="true" focusable="false" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M7 8v8M10 8v8M13 8v8M17 8v8"/></svg>${text('scan')}</button>`:''}
    ${scanner?btn('visualScan','visualScan','search'):''}<select id="category" aria-label="${text('category')}"><option value="">${text('all')}</option>${opts(categories.map(id => ({ id, name:id })), s.category)}</select></div>
    ${s.visualProductId?`<div class="scanned-barcode"><span>${text('visualSelected')}</span>${btn('clearVisual','clearVisual','','quiet')}</div>`:''}${s.barcodeSearch?`<div class="scanned-barcode" role="status"><span>${text('barcode')}: <strong>${esc(s.barcodeSearch)}</strong></span>${btn('clearBarcode','clearBarcode','','quiet')}</div>`:''}`;
}
const money=value=>typeof value==='number'?esc(new Intl.NumberFormat(language(),{style:'currency',currency:'GBP'}).format(value)):'—';
export function catalogue(s) {
  const venue=s.profile.restaurants.find(r=>r.id===s.rid),fb=isFB(venue),master=masterMode(venue);
  const split=equipmentMode(venue), bar=s.equipmentFilter==='__bar__'||barIds.includes(s.equipmentFilter)||s.equipmentFilter==='__bar_total__';
  const unique=items=>[...new Map(items.map(p=>[p.masterId||p.id,p])).values()];
  const all=s.products.filter(p=>Boolean(p.archived)===s.archived);
  const isBar=p=>barIds.includes(p.section)||s.sections.some(x=>x.id===p.section&&/bar inventory/i.test(x.name));
  const equipmentNav=!fb&&!s.archived?`<nav class="location-tabs equipment-tabs"><button type="button" data-action="equipmentFilter" data-value="__kitchen__" ${!bar?'aria-current="page"':''}>${text('kitchenware')} <strong>${unique(all.filter(p=>!isBar(p))).length} ${text('products')}</strong></button><button type="button" data-action="equipmentFilter" data-value="__bar__" ${bar?'aria-current="page"':''}>${text('barInventory')} <strong>${unique(all.filter(isBar)).length} ${text('products')}</strong></button></nav>`:'';
  const food=s.fbCatalogue==='food';
  const fbNav=fb&&!s.archived?`<nav class="location-tabs equipment-tabs">${['food','beverage'].map(k=>`<button type="button" data-action="fbCatalogue" data-value="${k}" ${(food?'food':'beverage')===k?'aria-current="page"':''}>${text(k==='food'?'foodInventory':'beverageInventory')} <strong>${unique(all.filter(p=>isFoodSection(p.section)===(k==='food'))).length} ${text('products')}</strong></button>`).join('')}</nav>`:'';
  const list=unique(all.filter(p=>s.archived||(fb?isFoodSection(p.section)===food:(bar?isBar(p):!isBar(p)))));
  const visual=s.products.find(p=>p.id===s.visualProductId);
  const products=list.filter(p=>(!visual||(p.masterId||p.id)===(visual.masterId||visual.id))&&matches(p,s.search,s.barcodeSearch)&&(!s.category||p.category===s.category));
  const page=fb?stockPage([...products].sort((a,b)=>a.name.localeCompare(b.name)),s.cataloguePage):null;
  const sections=[{name:s.archived?t('archived'):fb?t(food?'foodInventory':'beverageInventory'):t(bar?'barInventory':'kitchenware'),items:page?page.items:products}];
  const totals=stockTotals(s.products);
  const pagination=page&&page.pages>1?`<div class="actions stock-pagination"><button type="button" data-action="cataloguePage" data-value="${page.index-1}" ${page.index===0?'disabled':''}>${text('pagePrevious')}</button><span>${page.start}–${page.end} / ${products.length} · ${text('page')} ${page.index+1}/${page.pages}</span><button type="button" data-action="cataloguePage" data-value="${page.index+1}" ${page.index+1>=page.pages?'disabled':''}>${text('pageNext')}</button></div>`:'';
  const quantityControls=item=>`<p>${text('stockCount')}: <strong>${measure(s.productBaselines.get(item.id))}</strong></p>`;
  const cards = items => items.map(item => `<article class="card product"><div class="product-image">${photo(item)}</div><div class="product-body"><div class="eyebrow">${esc(item.category)}</div><h2>${esc(item.name)}</h2>

    ${item.notes ? `<p>${text('notes')}: ${esc(item.notes)}</p>` : ''}
    <div class="actions">${btn('edit','editProduct',item.id)}${btn(s.archived ? 'restore' : 'archive','archive',item.id,'quiet')}</div></div></article>`).join('');
  return heading('catalogue', btn('addProduct', 'editProduct', '', 'primary'))
    + `<p class="inventory-label">${text(fb?'fbStock':'equipmentStock')}</p><p class="muted">${text(navigator.onLine?'firebaseLoaded':'cachedCatalogue')} · ${unique(all).length} ${text('products')}</p>`
    + `<div class="actions">${btn('refreshCatalogue','refreshCatalogue')}${s.archived?btn('reports','tab','reports'):''}</div>${equipmentNav}${fbNav}${filters(s,list,true)}`
    + `<div id="catalogue-results">${pagination}${sections.map(section=>`<section><div class="heading"><h2>${esc(section.name)}</h2><span>${products.length} ${text('products')}</span></div><div class="product-grid">${cards(section.items)}</div></section>`).join('')}${pagination}</div>`
    + (products.length?'':empty('noProducts'));
}
function equipmentCombinedTable(s,rows,catalogue=false){
 return `<section class="card panel"><div class="heading"><h2>${text('equipmentBarTotal')}</h2>${catalogue?btn('exportExcel','exportEquipmentCombined') : ''}</div><p>${text('equipmentTotalHelp')}</p><div class="table-wrap"><table><thead><tr><th>${text('product')}</th><th>Bar 1</th><th>Bar 2</th><th>Bodega Esquina</th><th>${text('equipmentBarTotal')}</th>${catalogue?'<th>'+text('legacyCombined')+'</th>':''}</tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.name)}</td>${barIds.map(id=>`<td>${catalogue&&r.productIds[id]? `<button class="quiet" type="button" data-action="editProduct" data-value="${esc(r.productIds[id])}">${measure(r.values[id])}</button>`:measure(r.values[id])}</td>`).join('')}<td><strong>${measure(r.total)}</strong></td>${catalogue?'<td>'+measure(r.legacy)+'</td>':''}</tr>`).join('')}</tbody></table></div></section>`;
}
const staffDisplay=(s,uid)=>displayName(uid,s.staff,s.staffNames,t('staffNameMissing'),t('available'));
const nameAction=(s,uid)=>s.profile.admin&&uid?btn('setStaffName','staffDisplayName',uid,'quiet'):'';
export function settings(s) {
  const current = s.profile.restaurants.find(item => item.id === s.rid);
  return heading('settings') + `<details class="card panel"><summary><strong>${text('restaurant')}</strong></summary><div class="actions">${s.profile.admin?btn('newRestaurant','newRestaurant','','primary'):''}${s.profile.admin&&!isFB(current)?btn('edit','editRestaurant',s.rid):''}${s.profile.admin&&!isFB(current)?btn('camdenImport','camdenImport','','quiet'):''}</div></details><details class="card panel"><summary><strong>${text('inventoryManagement')}</strong></summary><div class="actions">${btn('import','settingsChoose','import')}${btn('backup','settingsChoose','backup')}${btn('activity','settingsChoose','activity')}${btn('archived','settingsChoose','archive')}</div></details>`
    + `<p class="inventory-label">${text(isFB(current)?'fbStock':'equipmentStock')}</p>`
    + (s.profile.admin&&!isFB(current)&&!equipmentMode(current)&&s.sections.some(x=>x.name.trim().toLowerCase()==='bar inventory')?`<section class="card panel"><h2>${text('splitEquipment')}</h2><p>${text('splitEquipmentHelp')}</p>${btn('backup','backup')}${btn('splitEquipment','splitEquipment','','primary')}</section>`:'')
    + (s.profile.admin&&isFB(current)&&!masterMode(current)?`<div class="actions">${btn('resetDrinks','resetDrinks','','quiet')}</div>`:'')
    + `<div class="cards"><details class="card panel"><summary><strong>${text('department')}</strong></summary><ul class="plain">${s.departments.map(d =>
      `<li>${esc(d.name)}${btn('edit','editDepartment',d.id,'quiet')}</li>`).join('')}</ul>
      ${btn('addDepartment','editDepartment','','primary')}</details>
    <details class="card panel"><summary><strong>${text('section')}</strong></summary><ul class="plain">${s.sections.map(part =>
      `<li>${esc(part.name)}${btn('edit','editSection',part.id,'quiet')}</li>`).join('')}</ul>
      ${btn('addSection','editSection','','primary')}</details>
    <details class="card panel"><summary><strong>${text('staff')}</strong></summary><ul class="plain">${s.staff.map(person =>
      `<li><span>${esc(person.name)} · ${text(person.role)}</span>${s.profile.admin ? btn('edit','editStaff',person.id,'quiet') : ''}</li>`).join('')}</ul>
      ${s.profile.admin ? btn('staff','editStaff','','primary') : ''}</details>
    </div>${s.profile.admin?`<details class="card panel"><summary><strong>${text('reportNames')}</strong></summary><p>${text('reportNamesHelp')}</p><ul class="plain">${[...new Set([s.user.uid,...s.staff.map(p=>p.id),...(s.staffNames||[]).map(p=>p.id),...(s.report?.rows||[]).flatMap(r=>[r.assignee,r.countedById]).filter(Boolean)])].map(uid=>`<li><span>${esc(staffDisplay(s,uid))}${uid===s.user.uid?' · '+text('yours'):''}</span>${nameAction(s,uid)}</li>`).join('')}</ul>${btn('setStaffName','staffDisplayName','','primary')}</details>`:''}<p class="muted">${esc(current?.name)}</p>`;
}
export function supplierCodeRow(i,m={}){return `<div class="supplier-code-row card panel" data-supplier-row="${i}">${field('supplier',input('sc_supplier_'+i,m.supplier,'maxlength="120"'))}${field('supplierCode',input('sc_code_'+i,m.code,'maxlength="100"'))}${field('supplierDescription',input('sc_description_'+i,m.description,'maxlength="160"'))}${field('packSize',input('sc_pack_'+i,m.packSize,'type="number" min="0.000001" max="1000000" step="any"'))}${btn('remove','removeSupplierCode',String(i),'quiet')}</div>`;}
export function invoiceHintRows(s,hints){return hints.length?hints.map(h=>`<div class="invoice-hint"><p>${esc(h.line)} ${h.method?`· ${text('match_'+h.method)}`:''}</p>${h.ids.map(id=>{const p=s.products.find(x=>x.id===id);return p?`<button type="button" data-action="addInvoiceHint" data-value="${esc(JSON.stringify([id,h.code||'']))}">${esc(p.name)} · ${esc(s.sections.find(x=>x.id===p.section)?.name||p.section)} +</button>`:'';}).join('')}</div>`).join(''):empty('invoiceNoHints');}
function ledgerOptions(s){return s.products.filter(p=>!p.archived&&p.section).sort((a,b)=>a.name.localeCompare(b.name)||a.section.localeCompare(b.section)).map(p=>({id:p.id,name:p.name+' · '+(s.sections.find(x=>x.id===p.section)?.name||p.section)+' · '+p.unit}));}
function ledgerSelect(s,name,required=true){return `<select name="${name}" ${required?'required':''}><option value="">${text('choose')}</option>${opts(ledgerOptions(s),'')}</select>`;}
export function invoiceLine(s,i){return `<div class="invoice-line card panel" data-line="${i}">${field('supplierCode',input('supplier_code_'+i,'','maxlength="100" autocomplete="off"'))}${btn('matchSupplierCode','matchSupplierCode',String(i))}${field('product',ledgerSelect(s,'product_'+i))}${btn('visualScan','visualScan','invoice:'+i)}${field('invoiceUnit',`<select name="pack_mode_${i}"><option value="unit">${text('countingUnits')}</option><option value="pack">${text('supplierPacks')}</option></select>`)}<div class="split">${field('invoiceQuantity',input('qty_'+i,'','type="number" min="0.000001" max="1000000" step="any" required'))}${field('invoiceUnitCost',input('cost_'+i,'','type="number" min="0" max="1000000" step="any" required'))}</div><p data-pack-preview role="status" class="muted"></p>${btn('remove','removeInvoiceLine',String(i),'quiet')}</div>`;}
export function reports(s){
 const r=s.report,fb=isFB(s.profile.restaurants.find(v=>v.id===s.rid)),filter=s.reportFilter||'all';
 const top=heading('reports',btn('refreshCatalogue','refreshReport','','quiet'))+`<p class="inventory-label">${text(fb?'fbStock':'equipmentStock')}</p><div class="actions">${btn('invoice','invoice','','primary')}${btn('movement','movement')}${fb?btn('monthlyGP','monthlyGP'):''}</div>${form('report',`<div class="inline">${field('month',input('month',s.reportMonth||s.month||s.defaultMonth,'type="month" required'))}${submit('load')}</div>`)}`;
 if(!r)return top+(s.reportLoading?empty('loading'):empty('noSessions'));
 const locations=reportLocations(r.rows),section=locations.some(x=>x.id===s.reportSection)?s.reportSection:'',scope=countScope(reportProgressRows(r.rows,section)),p=scope.progress,selection=reportSelection({...s,reportSection:section,reportDepartment:''}),codeFilter=s.reportCodeFilter||'all',summary=codeSummary(selection.scoped),qty=v=>v===undefined?'—':measure(v);
 const visible=new Set(normalizeColumns(s.reportColumns));if(codeFilter==='missingPhoto')visible.add('photo');else if(codeFilter!=='all'){visible.add('barcode');visible.add('supplierCode');}const cols=detailColumns.filter(c=>visible.has(c[0])),sort=visible.has(s.reportSort?.key)?s.reportSort:{key:'product',direction:'asc'},rows=sortReportRows(selection.rows,sort,row=>row.countedById?staffDisplay(s,row.countedById):row.countedBy);
 const displayCols=numberedColumns(cols);
 const reportPhoto=row=>{const image=row.currentPhoto?`<img src="${esc(row.currentPhoto)}" alt="" width="48" height="48" loading="lazy" decoding="async">`:`<span class="report-photo-placeholder" title="${text('noPhoto')}"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 3-3 6 6"/></svg><small>${text('noPhotoShort')}</small></span>`;return `<td class="report-photo-cell">${row.currentPhoto?`<button type="button" class="report-photo-button" data-action="openReportPhoto" data-value="${esc(row.id)}" aria-label="${text('enlargePhoto')}: ${esc(row.name)}" title="${text('enlargePhoto')}">${image}</button>`:image}</td>`;};
 const cell=(row,[key,prop],index)=>key==='photo'?reportPhoto(row):key==='rowNumber'?`<td class="report-row-number">${index+1}</td>`:key==='product'?`<td class="report-product-name">${row.codeActive?`<button type="button" class="report-product-link" data-action="editReportProduct" data-value="${esc(row.id)}" title="${text('editReportProduct')}">${esc(row.name||'—')}</button>`:esc(row.name||'—')}</td>`:['barcode','supplierCode'].includes(key)?'<td class="'+(!row.codeActive?'muted':row[prop]?'':'missed')+'">'+(row[prop]?esc(row[prop]):row.codeActive?text('codeMissing'):'—')+'</td>':key==='targetQuantity'&&row.targetIncomplete&&Number.isFinite(row.target)?`<td title="${text('partialTargetHelp')}">${qty(row.target)} *</td>`:key==='targetDifference'||key==='toBuy'?`<td class="${key==='toBuy'&&row[prop]>0||key==='targetDifference'&&row[prop]<0?'missed':'muted'}">${qty(row[prop])}</td>`:key==='discrepancy'?'<td title="'+text('discrepancyHelp')+'" class="'+(row.difference<0?'missed':row.difference>0?'done':'muted')+'">'+(Number.isFinite(row.difference)?(row.difference>0?'+':'')+measure(row.difference):'—')+'</td>':key==='countState'?'<td class="'+(row.countStatus==='notCounted'?'missed':row.countStatus==='zeroConfirmed'?'zero':row.countStatus==='notPlanned'?'muted':'done')+'">'+text(row.countStatus)+'</td>':'<td>'+(typeof row[prop]==='number'?qty(row[prop]):esc(key==='employee'&&row.countedById?staffDisplay(s,row.countedById):(row[prop]||'—')))+'</td>';
 const detailHeader=key=>{if(key==='rowNumber')return `<th scope="col" class="report-row-number" title="${text('reportRowNumber')}">#</th>`;const active=sort.key===key,arrow=active?(sort.direction==='desc'?'↓':'↑'):'↕';return `<th scope="col" aria-sort="${active?(sort.direction==='desc'?'descending':'ascending'):'none'}"><button type="button" class="report-sort-button" data-action="reportSort" data-value="${esc(key)}" title="${text('reportSortHelp')}">${text(key)} <span class="${active?'active-sort':''}" aria-hidden="true">${arrow}</span></button></th>`;};
 const cards=items=>`<div class="report-metrics">${items.map(([k,v])=>`<div class="card panel"><small>${text(k)}</small><strong class="${k==='notCounted'?'missed':k==='zeroConfirmed'?'zero':''}">${esc(v)}</strong></div>`).join('')}</div>`;
 const table=(keys,body)=>`<div class="table-wrap"><table><thead><tr>${keys.map(k=>`<th>${text(k)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
 return top+`<div class="heading"><h2>${monthName(r.month)}</h2><div class="actions">${btn('exportCsv','exportCsv')}${btn('exportExcel','exportReportExcel','','primary')}</div></div>`
 +`<nav class="location-tabs equipment-tabs" aria-label="${text('location')}">${[{id:'',name:t('allReportLocations')},...locations.map(l=>({...l,name:l.id==='__bar_total__'?t('equipmentBarTotal'):l.name}))].map(l=>`<button type="button" data-action="reportLocation" data-value="${esc(l.id)}" ${section===l.id?'aria-current="page"':''}>${esc(l.name)}</button>`).join('')}</nav><p class="muted">${text('locationFilterHelp')}</p>`

 +cards([['totalToCount',p.total],['counted',p.counted],['notCounted',p.missing],['zeroConfirmed',p.zero],['notPlanned',p.notPlanned],['completion',p.percent+'%']])
 +`<progress max="100" value="${p.percent}"></progress>`+(p.total?'':empty('noSessions'))
 +table(['section','counted','notCounted','zeroConfirmed'],p.sections.map(l=>`<tr><td>${esc(l.name)}</td><td>${l.counted}/${l.total}</td><td class="missed">${l.missing}</td><td>${l.zero}</td></tr>`).join(''))
 +`<h2>${text('purchaseSummary')}</h2>`+cards([['purchase',money(r.purchases)],['return',money(r.returns)],['netPurchases',money(r.netPurchases)],...(fb?[['nextValue',money(r.rows.reduce((a,b)=>a+(b.nextValue??0),0))]]:[])])
 + (fb?`<section class="card panel"><div class="heading"><h2>${text('monthlyGP')}</h2>${btn('monthlyGP','monthlyGP')}</div><p class="muted">${text('gpHelp')}</p>${r.gpResult?cards([['netSales',money(r.gp.sales)],['openingValue',money(r.gp.opening)],['netPurchases',money(r.gp.purchases)],['closingValue',money(r.gp.closing)],['costOfGoods',money(r.gpResult.cost)],['grossProfit',money(r.gpResult.profit)],['gpMargin',r.gpResult.margin.toFixed(2)+'%'],['costPercent',r.gpResult.costPercent.toFixed(2)+'%']])+`<p class="muted">${text('gpSavedNote')}</p>`:empty('gpNotSaved')}</section>`:'')
 +`<div class="heading"><h2>${text('supplierAnalysis')}</h2>${btn('load','supplierAnalysis')}</div><p class="muted">${text('priceHelp')}</p>`
 +(r.supplierPrices?table(['supplier','product','unit','quantity','latestPrice','priorPrice','priceChange','averagePrice','invoiceNumber'],r.supplierPrices.map(x=>`<tr><td>${esc(x.supplier)}</td><td>${esc(x.name)}</td><td>${esc(x.unit)}</td><td>${measure(x.quantity)}</td><td>${money(x.price)}</td><td>${money(x.previous)}</td><td>${x.change===undefined?'—':esc(x.change.toFixed(2)+'%')}</td><td>${money(x.average)}</td><td>${esc(x.invoice)} · ${esc(x.date)}</td></tr>`).join(''))+(r.supplierPrices.length?'':empty('noLedger')):'')
 +`<p class="muted">${text('consumptionHelp')}</p>${r.openingVerified?'':`<p class="missed">${text('openingNotVerified')}</p>`}${r.unmatched?`<p class="missed">${text('unmatchedLedger')}: ${r.unmatched}</p>`:''}
 <div class="heading"><h2>${text('stockReport')}</h2><button type="button" data-action="reportColumns">${text('reportColumns')} · ${cols.length}/${detailColumns.length}</button></div><div class="actions">${['all','countConfirmed','notCounted','zeroConfirmed','notPlanned'].map(k=>btn(k,'reportFilter',k,filter===k?'primary':'')).join('')}</div>`
 +`<div class="report-code-filter">${field('codeFilter',`<select id="report-code-filter">${opts(codeFilters.map(id=>({id,name:t(id)})),codeFilter)}</select>`)}<div><p>${text('missingBarcode')}: <strong>${summary.missingBarcode}/${summary.total}</strong> · ${text('missingSupplierCode')}: <strong>${summary.missingSupplierCode}/${summary.total}</strong> · ${text('missingPhoto')}: <strong>${summary.missingPhoto}/${summary.total}</strong></p><p class="muted">${text('codeFilterHelp')}</p></div></div>`
 +`<p class="muted">${text('unifiedReportHelp')} · * ${text('partialTargetHelp')}</p>`
 +(visible.has('discrepancy')?`<p class="muted">${text('discrepancyHelp')}</p>`:'')
 +`<div class="report-search-row">${field('reportSearch',`<input type="search" id="report-search" value="${esc(s.reportQuery||'')}" placeholder="${text('reportSearch')}" autocomplete="off">`)}${btn('reportResetFilters','reportResetFilters','','quiet')}</div><p class="muted">${text('reportSortHelp')} · ${text('reportShowing')}: <strong>${rows.length}</strong> / ${selection.scoped.length}</p>`
 +`<div class="table-wrap" id="report-detail-table"><table><thead><tr>${displayCols.map(c=>detailHeader(c[0])).join('')}</tr></thead><tbody>${rows.map((row,index)=>'<tr>'+displayCols.map(c=>cell(row,c,index)).join('')+'</tr>').join('')}</tbody></table></div>`+(rows.length?'':empty('noProducts'))

 +(!fb&&r.breakages?`<section class="card panel"><h2>${text('breakageReport')}</h2><p>${text('breakageExpectedHelp')}</p><p><strong>${r.breakages.quantity}</strong> ${text('brokenUnits')} · ${text('replacementCost')}: ${money(r.breakages.knownCost)} ${r.breakages.missingCost?' · '+r.breakages.missingCost+' '+text('missingReplacementCost'):''}</p><div class="table-wrap"><table><thead><tr><th>${text('deliveryDate')}</th><th>${text('product')}</th><th>${text('location')}</th><th>${text('quantity')}</th><th>${text('reason')}</th><th>${text('staff')}</th><th>${text('replacementCost')}</th></tr></thead><tbody>${r.breakages.lines.map(l=>`<tr><td>${esc(l.date)}</td><td>${esc(l.name)}</td><td>${esc(s.sections.find(x=>x.id===l.section)?.name||l.section)}</td><td>${measure(l.quantity)}</td><td>${l.reason?text('breakage_'+l.reason):'—'}</td><td>${esc(staffDisplay(s,l.actor))}</td><td>${money(l.cost)}</td></tr>`).join('')}</tbody></table></div></section>`:'')
 +`<h2>${text('ledgerHistory')}</h2>${r.ledger.length?r.ledger.map(e=>`<details class="card panel"><summary>${esc(e.date)} · ${text(e.kind)} · ${esc(e.supplier||e.note||'')} ${esc(e.invoiceNumber)} ${['purchase','return'].includes(e.kind)?money(e.net):''}</summary><p>${esc(e.note)} · ${esc(staffDisplay(s,e.updatedBy))}</p><ul class="plain">${e.lines.map(l=>`<li>${esc(l.name)} · ${esc(s.sections.find(x=>x.id===l.section)?.name||l.section)} · ${measure(l.quantity)} ${esc(l.unit)} ${l.cost===undefined?'':money(l.cost)}</li>`).join('')}</ul></details>`).join(''):empty('noLedger')}`
 +`<div class="cards">${[['department',scope.departments],['employee',scope.employees]].map(([label,items])=>`<section class="card panel"><h2>${text(label)}</h2><ul class="plain">${items.map(x=>`<li><span>${esc(label==='employee'?staffDisplay(s,x.key):x.key||text('available'))}${label==='employee'&&x.key&&staffDisplay(s,x.key)===t('staffNameMissing')?nameAction(s,x.key):''}</span><strong>${x.done}/${x.total} · ${x.percent}%</strong></li>`).join('')}</ul></section>`).join('')}</div>`;
}

export function spotCards(s,items,draft,saved){
 const fractional=isFB(s.profile.restaurants.find(r=>r.id===s.rid));
 return items.map(item=>{const raw=draft.get(item.id),q=saved.get(item.id),hasDraft=draft.has(item.id),value=hasDraft?raw:q??'',mark=hasDraft?(raw==='0'?'zeroConfirmed':'spotReady'):q!==undefined?'spotSaved':'notCounted';
 return `<article class="card product" data-spot-card="${esc(item.id)}"><div class="product-image">${photo(item)}</div><div class="product-body"><div class="eyebrow">${esc(item.category)}</div><h2>${esc(item.name)}</h2><p>${[s.sections.find(x=>x.id===item.section)?.name||item.section,item.unit,item.barcode].filter(Boolean).map(esc).join(' · ')}</p>${item.notes?`<p>${text('notes')}: ${esc(item.notes)}</p>`:''}<div class="count-entry"><span>${text('quantity')}</span>${countStepper(`<input data-spot-count="${esc(item.id)}" aria-label="${text('quantity')}: ${esc(item.name)}" type="number" min="0" max="${MAX_STOCK}" step="any" inputmode="decimal" placeholder="${text('uncounted')}" value="${esc(value)}">`,fractional,'spotStep',item.id)}</div><p data-spot-mark class="count-mark ${hasDraft||q!==undefined?'done':'missed'}">${text(mark)}</p><div class="actions">${btn('confirmZero','spotZero',item.id)}${btn('clearSpotEntry','clearSpotEntry',item.id,'quiet')}</div></div></article>`;}).join('');
}
export function breakagePreview(item){return `<div class="breakage-preview">${photo(item)}<div><strong>${esc(item.name)}</strong><p>${esc(item.location)} · ${esc(item.unit)}</p></div></div>`;}
export function breakageQueue(s,requests){
 const rows=[...requests].sort((a,b)=>(a.status==='pending'?0:1)-(b.status==='pending'?0:1)||b.date.localeCompare(a.date));
 return `<h2>${text('breakageHistory')}</h2>${rows.length?rows.map(r=>`<details class="card panel"><summary>${esc(r.date)} · ${esc(r.name)} × ${esc(r.quantity)} · ${text('breakage_'+r.status)}</summary><p>${esc(r.section)} · ${text('breakage_'+r.reason)} · ${esc(r.note)}</p>${s.manage?`<p>${esc(staffDisplay(s,r.updatedBy))}</p>`:''}${r.evidence&&validEvidence(r.evidence)?`<img class="breakage-evidence" src="${esc(r.evidence)}" alt="">`:''}${s.manage&&r.status==='pending'?`<div class="actions">${btn('approve','reviewBreakage',JSON.stringify([r.id,true]),'primary')}${btn('breakageReject','reviewBreakage',JSON.stringify([r.id,false]))}</div>`:''}</details>`).join(''):empty('noLedger')}`;
}
export function dialogContent(s, kind, id) {
 if(kind==='staffDisplayName')return ['setStaffName',form(kind,`<p>${text('reportNamesHelp')}</p>${field('staffUid',input('uid',id,'required maxlength="128" '+(id?'readonly':'')))}${field('staffName',input('name',s.staffNames?.find(p=>p.id===id)?.name||s.staff.find(p=>p.id===id)?.name||'','required maxlength="80"'))}${submit('save')}`)];

 if(kind==='reportColumns'){
 const selected=new Set(normalizeColumns(s.reportColumns));
 const boxes=detailColumns.map(([key])=>'<label><input type="checkbox" name="col_'+key+'" '+(selected.has(key)?'checked ':'')+(key==='product'?'disabled':'')+'><span>'+text(key)+'</span></label>').join('');
 return ['reportColumns',form(kind,'<p>'+text('reportColumnsHelp')+'</p><div class="actions">'+btn('reportColumnsAll','reportColumnsAll')+btn('reportColumnsDefault','reportColumnsDefault')+'</div><div class="report-column-options">'+boxes+'</div>'+submit('reportColumnsApply'))];
 }
 const d=new Date(),today=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 const date=field('deliveryDate',input('date',today,'type="date" required')),note=field('notes',input('note','','maxlength="1000"'));
 if(kind==='breakage')return ['breakageRegister',form(kind,`<p>${text('breakageHelp')}</p>${date}${field('location','<select name="breakageLocation"></select>')}${field('searchName',input('breakageSearch','','type="search" autocomplete="off"'))}<div class="actions">${btn('scan','scan','breakage')}${btn('visualScan','visualScan','breakage')}${btn('clearBarcode','clearBreakageSearch')}</div><p data-breakage-match role="status"></p>${field('product','<select name="product" required></select>')}<div data-breakage-preview></div><div class="count-entry"><span>${text('quantity')}</span><div class="count-stepper-main"><button type="button" data-action="breakageStep" data-value="-1" aria-label="${text('quantityMinus')}" title="${text('quantityMinus')}">−</button>${input('quantity',1,'type="number" required min="1" max="1000000" step="1" inputmode="numeric"')}<button type="button" class="primary" data-action="breakageStep" data-value="1" aria-label="${text('quantityPlus')}" title="${text('quantityPlus')}">+</button></div></div>${field('reason',`<select name="reason" required>${opts(reasons.map(id=>({id,name:t('breakage_'+id)})),'accidental')}</select>`)}${note}${photoInput('breakageEvidence','evidence')}${submit('breakageSubmit')}`)+'<div data-breakage-queue></div>'];
 if(kind==='invoice')return ['invoice',form(kind,`<p>${text('invoiceHelp')}</p><details class="card panel"><summary>${text('invoiceScan')}</summary><p>${text('invoiceScanHelp')}</p>${photoInput('invoiceScan','invoiceImage')}${btn('scanInvoiceImage','scanInvoiceImage')}<p data-invoice-scan-status role="status"></p>${field('invoiceText','<textarea name="invoiceText" rows="7" maxlength="50000"></textarea>')}${field('location',`<select name="invoiceLocation"><option value="">${text('all')}</option>${opts(s.sections,'')}</select>`)}${btn('invoiceHints','invoiceHints')}<div data-invoice-hints></div></details>${field('countState',`<select name="kind"><option value="purchase">${text('purchase')}</option><option value="return">${text('return')}</option></select>`)}${field('supplier',input('supplier','','maxlength="120" required'))}${field('invoiceNumber',input('invoiceNumber','','maxlength="120" required'))}${date}<div data-invoice-lines data-next="1">${invoiceLine(s,0)}</div>${btn('addLine','addInvoiceLine')}${note}${submit('approveLedger')}`)];
 if(kind==='movement')return ['movement',form(kind,`<p>${text('movementHelp')}</p>${field('countState',`<select name="kind"><option value="transfer">${text('transfer')}</option><option value="waste">${text('waste')}</option><option value="breakage">${text('breakage')}</option></select>`)}${date}${field('sourceLocation',ledgerSelect(s,'source'))}${field('destinationLocation',ledgerSelect(s,'destination',false))}${field('quantity',input('quantity','','type="number" min="0.000001" step="any" required'))}${note}${submit('approveLedger')}`)];
 if(kind==='parLevel'){const item=s.products.find(p=>p.id===id),par=s.report?.pars.find(p=>p.id===id);return ['parLevel',form(kind,`<p>${text('parHelp')}</p>${field('product',`<select name="product" required><option value="">${text('choose')}</option>${opts(ledgerOptions(s),id)}</select>`)}${field('parLevel',input('level',par?.level??'','type="number" min="0" max="1000000" step="any" required'))}${submit('save')}`)];}
 if(kind==='monthlyGP'){const r=s.report,g=r?.gp;return ['monthlyGP',form(kind,`<p>${text('gpHelp')}</p><p>${text('gpReview')}</p>${field('month',input('month',r?.month||s.reportMonth||s.defaultMonth,'type="month" readonly required'))}${field('openingValue',input('opening',g?.opening??r?.opening??'','type="number" min="0" step=".01" required'))}${field('netPurchases',input('purchases',g?.purchases??r?.netPurchases??'','type="number" step=".01" required'))}${field('closingValue',input('closing',g?.closing??r?.closing??'','type="number" min="0" step=".01" required'))}${field('netSales',input('sales',g?.sales??'','type="number" min=".01" step=".01" required'))}<label><input type="checkbox" name="confirmed" required> ${text('gpConfirm')}</label>${submit('save')}`)];}
 if(kind==='spot')return ['spot',form(kind,`<p>${text('spotHelp')}</p><div class="spot-top"><div>${date}</div><div>${note}</div></div><div class="card summary spot-summary"><div><strong data-spot-progress>0</strong><p data-spot-status class="muted" role="status"></p></div><progress data-spot-progress-bar value="0" max="1" aria-label="${text('completion')}"></progress></div><div class="spot-picker"><nav class="location-tabs equipment-tabs" data-spot-locations aria-label="${text('location')}"></nav><div class="spot-search-row"><input id="spot-search" type="search" autocomplete="off" placeholder="${text('searchName')}" aria-label="${text('searchName')}"><button type="button" class="barcode-scan" data-action="scan" data-value="spot"><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M7 8v8M10 8v8M13 8v8M17 8v8"/></svg>${text('scan')}</button>${btn('visualScan','visualScan','spot')}</div><div data-spot-barcode hidden></div><div class="spot-filter-row">${field('category','<select id="spot-category"></select>')}${field('countState',`<select id="spot-status-filter"><option value="">${text('all')}</option><option value="missing">${text('notCounted')}</option><option value="entered">${text('counted')}</option></select>`)}</div></div><div data-spot-grid class="product-grid"></div><div class="spot-footer"><span data-spot-pending role="status"></span>${submit('saveSpotCounts')}</div>`)];

  if (kind === 'camdenImport') return ['camdenImport', form(kind, `<p>${text('camdenImportHelp')}</p><input name="sheet" required type="file" accept=".json,application/json">${submit('camdenImport')}`)];
  if (kind === 'editProduct') {
    const item = s.products.find(product => product.id === id) || {};
    const targetItems=item.masterId?s.products.filter(p=>p.masterId===item.masterId):item.id?[item]:[];
    const targets=targetItems.map((p,i)=>{const label=p.location||s.sections.find(x=>x.id===p.section)?.name||p.name;return `<input type="hidden" name="target_id_${i}" value="${esc(p.id)}"><label class="field"><span>${esc(label)}</span>${input('target_value_'+i,s.cataloguePars?.find(x=>x.id===p.id)?.level,'type="number" min="0" max="1000000" step="any"')}</label>`;}).join('');
    return [id ? 'edit' : 'addProduct', form(kind, `<input type="hidden" name="id" value="${esc(id)}">
      ${field('name', input('name',item.name,'required maxlength="120"'))}
      ${field('barcode',input('barcode',item.barcode,'maxlength="100" inputmode="numeric"'))}
      <details class="card panel"><summary>${text('supplierCodes')}</summary><p>${text('supplierCodesHelp')}</p><div data-supplier-rows data-next="${item.supplierCodes?.length||0}">${(item.supplierCodes||[]).map((m,i)=>supplierCodeRow(i,m)).join('')}</div>${btn('addSupplierCode','addSupplierCode')}</details>
      <div class="actions">${btn('scan','scan','product')}${btn('lookup')}</div>
      ${photoInput('label','label')}
      <div class="split">${field('category',input('category',item.category,'required maxlength="80"'))}
      ${field('unit',input('unit',item.unit,'required maxlength="40"'))}
      ${field('location',input('location',item.location,'maxlength="100"'))}
      ${item.masterId?`<input type="hidden" name="section" value="${esc(item.section)}"><p>${esc(item.location)} · ${text('masterEditHelp')}</p>`:field('section',`<select name="section" required><option value="">${text('choose')}</option>${opts(s.sections,item.section||(isFB(s.profile.restaurants.find(r=>r.id===s.rid))?(s.fbCatalogue==='food'?s.sections.find(p=>isFoodSection(p.id))?.id:s.locationFilter):s.equipmentFilter))}</select>`)}
      <div class="count-entry"><span>${text('starting')}</span>${countStepper(input('baseline',s.productBaselines.get(id),'type="number" min="0" max="1000000" step="any" inputmode="decimal" aria-label="'+text('starting')+'"'),isFB(s.profile.restaurants.find(r=>r.id===s.rid)),'formQuantityStep','baseline')}</div></div>
      ${`<div class="split">${field('supplier',input('supplier',item.supplier,'maxlength="120"'))}${field('costPrice',input('costPrice',item.costPrice,'type="number" min="0" max="1000000" step="any" inputmode="decimal"'))}</div>`}
      ${item.photo ? `<div class="thumbnail">${photo(item)}</div><label><input type="checkbox" name="removePhoto"> ${text('removePhoto')}</label>` : ''}
      ${targets?`<section class="card panel"><h2>${text('stockTargets')}</h2>${targets}</section>`:''}
      ${field('notes',input('notes',item.notes,'maxlength="1000"'))}${photoInput('photo','photo')}${submit()}`)];
  }
  if (kind === 'editStaff') {
    const person = s.staff.find(row => row.id === id);
    return ['staff', form(kind, field('staffUid',input('uid',id,`required maxlength="128" ${id ? 'readonly' : ''}`))
      + field('staffName',input('name',person?.name,'required maxlength="80"'))
      + field('role',`<select name="role">${opts(['employee','manager'].map(id=>({id,name:t(id)})),person?.role)}</select>`)
      + `<div class="actions">${submit()}${id ? btn('remove','removeStaff',id) : ''}</div>`)];
  }
  if (kind === 'import' && isFB(s.profile.restaurants.find(r=>r.id===s.rid))) return ['import',form(kind,`${field('inventoryType',`<select name="fbImportKind"><option value="beverage">${text('beverageInventory')}</option><option value="food">${text('foodInventory')}</option></select>`)}<p>${text('foodImportHelp')}</p><p class="muted">${text('masterImportHelp')}</p><input name="sheet" required type="file" accept=".csv,.xlsx"><progress data-import-progress max="1" value="0" hidden></progress><p data-import-status role="status" aria-live="polite"></p>${submit('import')}`)];
  if (kind === 'import') return ['import', form(kind, `<p>${text(isFB(s.profile.restaurants.find(r=>r.id===s.rid))?'fbImportHelp':'importHelp')}</p><input name="sheet" required type="file" accept=".csv,.xlsx">
    ${field('defaultSection',`<select name="defaultSection"><option value="">${text('choose')}</option>${opts(s.sections,'')}</select>`)}
    ${isFB(s.profile.restaurants.find(r=>r.id===s.rid))?`<label><input type="checkbox" name="resume" checked> ${text('importResume')}</label>`:''}
    <progress data-import-progress max="1" value="0" hidden></progress><p data-import-status role="status" aria-live="polite"></p><button type="button" data-import-stop hidden>${text('importStop')}</button>
    ${submit('import')}`)];
  if (kind === 'correct') return ['correct', form(kind,
    `<input name="product" type="hidden" value="${esc(id)}">`
    + field('quantity',input('quantity',s.counts.get(id)?.quantity,'type="number" min="0" max="1000000" step="any" required'))
    + field('reason',input('reason','','required maxlength="1000"')) + submit())];
  const groups = { editRestaurant: ['restaurant',s.profile.restaurants], newRestaurant:['newRestaurant',[]],
    editDepartment:['department',s.departments], editSection:['section',s.sections] };
  const [title, list] = groups[kind];
  const row = list.find(item => item.id === id);
  return [title, form(kind, `<input type="hidden" name="id" value="${esc(id)}">`
    + field('name',input('name',row?.name,'required maxlength="100"'))
    + (kind === 'editSection' ? field('department',`<select name="department" required><option value="">${text('choose')}</option>${opts(s.departments,row?.department)}</select>`) : '')
    + submit())];
}
