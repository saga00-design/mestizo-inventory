import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, writeBatch } from 'firebase/firestore';

const projectId = 'demo-mestizo-inventory';
const url = process.env.APP_URL || 'http://127.0.0.1:4173';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
assert.match(authHost,/^(127\.0\.0\.1|localhost):\d+$/);
assert.match(process.env.FIRESTORE_EMULATOR_HOST || '',/^(127\.0\.0\.1|localhost):\d+$/);
const env = await initializeTestEnvironment({ projectId });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args:['--no-sandbox'] });
const rid = 'browser-' + crypto.randomUUID();
const root = 'restaurants/' + rid;
const month = '2026-12';
const target = root + '/sessions/' + month + '/sections/bar/rounds/r/counts/mezcal';
const password = 'emulator-test-only';
const context = await browser.newContext({ viewport: { width:390,height:844 } });
const reviewerContext = await browser.newContext({ viewport: { width:1180,height:900 } });
const page = await context.newPage();
const managerPage = await reviewerContext.newPage();
page.setDefaultTimeout(15000);
managerPage.setDefaultTimeout(15000);
for (const current of [page, managerPage]) {
  current.on('pageerror', error => console.error('Browser error:', error.message));
  current.on('requestfailed', request => {
    if (request.url().startsWith(url)) console.error('App request failed:', request.url(), request.failure()?.errorText);
  });
  current.on('console', message => {
    if (message.type() === 'error' && /FirebaseError/.test(message.text())) console.error(message.text());
  });
}
async function account(role) {
  const email = `${role}-${rid}@example.test`;
  const response = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, {
    method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({email,password,returnSecureToken:true}),
  });
  const result = await response.json();
  assert.ok(response.ok, JSON.stringify(result));
  return { email, uid:result.localId };
}
async function login(current, email) {
  await current.goto(url);
  await current.getByLabel('Email', { exact:true }).fill(email);
  await current.getByLabel('Password', { exact:true }).fill(password);
  await current.getByRole('button',{name:'Sign in',exact:true}).click();
  await current.getByRole('heading',{name:email.startsWith('manager-')?'Catalogue':'Stock counts',exact:true}).waitFor();
}

try {
  const [employee, manager] = await Promise.all([account('employee'),account('manager')]);
  await env.withSecurityRulesDisabled(async fixture => {
    const db = fixture.firestore();
    const batch = writeBatch(db);
    const documents = {
      [root]:{ name:'Mestizo Camden' },
      [root + '/staff/' + employee.uid]:{ name:'Camden counter',role:'employee' },
      [`users/${employee.uid}/restaurants/${rid}`]:{ role:'employee' },
      [`users/${manager.uid}/restaurants/${rid}`]:{ role:'manager' },
      [root + '/departments/drinks']:{name:'Drinks'},
      [root + '/sections/bar']:{name:'Main bar',department:'drinks'},
      [root + '/products/mezcal']:{name:'Test Mezcal',category:'Spirits',location:'Shelf A',unit:'bottle',
        barcode:'01234567',photo:'',archived:false,section:'bar'},
      [root + '/products/syrup']:{name:'Test Syrup',category:'Mixers',location:'Shelf B',unit:'bottle',
        barcode:'12345678',photo:'',archived:false,section:'bar'},
      [root + '/baselines/mezcal']:{ quantity:19 },
    };
    for (const [path, data] of Object.entries(documents)) batch.set(doc(db,path),data);
    await batch.commit();
  });

  await Promise.all([login(page,employee.email),login(managerPage,manager.email)]);
  await managerPage.getByRole('button',{name:'Catalogue',exact:true}).click();
  await managerPage.getByRole('heading',{name:'Test Mezcal',exact:true}).waitFor();
  await managerPage.reload();
  await managerPage.getByRole('heading',{name:'Test Mezcal',exact:true}).waitFor();
  const secondDevice = await browser.newContext({viewport:{width:390,height:844}});
  try { const mobile = await secondDevice.newPage(); await login(mobile,manager.email); await mobile.getByRole('heading',{name:'Test Mezcal',exact:true}).waitFor(); } finally { await secondDevice.close(); }
  await managerPage.getByRole('button',{name:'Import CSV or Excel',exact:true}).click();
  await managerPage.locator('input[name=sheet]').setInputFiles({
    name:'existing-inventory.csv', mimeType:'text/csv',
    buffer:Buffer.from('name,category,unit,location,barcode,section,quantity\nTest Ginger,Mixers,can,Shelf C,00123456,Main bar,0\n'),
  });
  managerPage.once('dialog', native => native.accept());
  await managerPage.getByRole('dialog').getByRole('button',{name:'Import CSV or Excel',exact:true}).click();
  await managerPage.getByRole('heading',{name:'Test Ginger',exact:true}).waitFor();
  const ginger = managerPage.getByRole('article').filter({has:managerPage.getByRole('heading',{name:'Test Ginger',exact:true})});
  await ginger.getByRole('button',{name:'Edit',exact:true}).click();
  await managerPage.locator('input[name=photo]').setInputFiles('public/icon-192.webp');
  await managerPage.getByRole('button',{name:'Save',exact:true}).click();
  await ginger.locator('img[src^="data:image/jpeg"]').waitFor();
  await managerPage.getByRole('button',{name:'Stock counts',exact:true}).click();
  await managerPage.getByLabel('Month', { exact:true }).fill(month);
  await managerPage.getByRole('button',{name:'Start new monthly count'}).click();
  await managerPage.getByRole('heading',{name:'Main bar',exact:true}).waitFor();
  await page.getByRole('button',{name:'Open section',exact:true}).click();
  await page.getByRole('button',{name:'Start counting',exact:true}).click();
  const count = page.locator('[data-count="mezcal"]');
  await count.waitFor();
  assert.equal(await page.getByText('Previous quantity', { exact:true }).count(),0);
  assert.equal(await page.locator('[data-count="syrup"]').inputValue(),'');
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
  await context.setOffline(true);
  await count.fill('0');
  await count.blur();
  await page.getByText('Waiting for sync', { exact:true }).waitFor();
  await env.withSecurityRulesDisabled(async fixture => {
    assert.equal((await getDoc(doc(fixture.firestore(),target))).exists(),false);
  });
  await page.reload({ waitUntil:'domcontentloaded' });
  await page.getByRole('button',{name:'Open section',exact:true}).click();
  await page.waitForFunction(() => document.querySelector('[data-count="mezcal"]')?.value === '0');
  await context.setOffline(false);
  await page.getByText('All counts saved', { exact:true }).waitFor();
  page.once('dialog', native => native.accept());
  await page.getByRole('button',{name:'Submit count',exact:true}).click();
  await page.getByText('Submitted',{exact:true}).waitFor();

  await managerPage.getByRole('button',{name:'Open section',exact:true}).click();
  await managerPage.getByRole('button',{name:'Start review',exact:true}).click();
  await managerPage.getByRole('article').filter({has:managerPage.getByRole('heading',{name:'Test Mezcal',exact:true})})
    .getByRole('button',{name:'Correct quantity',exact:true}).click();
  await managerPage.getByRole('dialog').getByLabel('Quantity',{exact:true}).fill('2');
  await managerPage.getByRole('dialog').getByLabel('Reason',{exact:true}).fill('Checked the back shelf');
  await managerPage.getByRole('button',{name:'Save',exact:true}).click();
  await managerPage.getByRole('dialog').waitFor({state:'hidden'});
  await managerPage.getByRole('button',{name:'Approve section',exact:true}).click();
  await managerPage.getByText('Approved',{exact:true}).waitFor();
  await managerPage.getByRole('button',{name:'Back to sections',exact:true}).click();
  managerPage.once('dialog', native => native.accept());
  await managerPage.getByRole('button',{name:'Finalise month',exact:true}).click();
  await managerPage.getByText('Finalised',{exact:true}).waitFor();

  await managerPage.getByRole('button',{name:'Reports',exact:true}).click();
  await managerPage.getByRole('button',{name:'Load',exact:true}).click();
  const row = managerPage.getByRole('row',{name:/Test Mezcal/});
  await row.waitFor();
  assert.deepEqual(await row.getByRole('cell').allTextContents(),['Main bar','Test Mezcal','2','19','-17']);
  assert.match(await managerPage.getByRole('row',{name:/Test Syrup/}).innerText(),/Uncounted/);
  assert.deepEqual(await managerPage.getByRole('row',{name:/Test Ginger/}).getByRole('cell').allTextContents(),
    ['Main bar','Test Ginger','Uncounted','0','—']);
  const [exported] = await Promise.all([
    managerPage.waitForEvent('download'),managerPage.getByRole('button',{name:'Export CSV'}).click(),
  ]);
  assert.match(exported.suggestedFilename(),/\.csv$/);
  await page.getByLabel('Language',{exact:true}).selectOption('es');
  await page.getByRole('heading',{name:'Conteos de inventario',exact:true}).waitFor();
  await page.getByLabel('Idioma',{exact:true}).selectOption('ne');
  await page.getByRole('heading',{name:'मौज्दात गणना',exact:true}).waitFor();
  console.log('Passed: production-build PWA, employee and manager sign-in, CSV import with a zero starting quantity, photo upload, session creation, offline reload and sync, review, correction, approval, finalisation, reports, CSV and language switching.');
} catch (error) {
  console.error('Employee page assets:', await page.evaluate(async () => ({ scripts:[...document.scripts].map(item=>item.src), cached:await caches.keys(), worker:navigator.serviceWorker?.controller?.state })).catch(() => null));
  console.error('Employee screen:', await page.locator('body').innerText({ timeout:2000 }).catch(() => page.url()));
  console.error('Manager screen:', await managerPage.locator('body').innerText({ timeout:2000 }).catch(() => managerPage.url()));
  throw error;
} finally {
  await browser.close();
  await env.cleanup();
}
