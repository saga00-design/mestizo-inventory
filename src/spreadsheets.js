import Papa from 'papaparse';
import { fbFields } from './fb-stock.js';
import { stockIdentity, stableStockId } from './duplicate-stock.js';
import { parseMasterRows } from './master-stock.js';
import {parseFoodRows} from './food-stock.js';

const clean = value => String(value ?? '').trim();
async function readInventoryFile(file){
  return file.name.toLowerCase().endsWith('.xlsx')
    ? await (await import('read-excel-file/browser')).readSheet(file)
    : await new Promise((resolve, reject) => Papa.parse(file, {
      skipEmptyLines: 'greedy',
      complete: ({ data, errors }) => errors.length ? reject(new Error('importInvalid')) : resolve(data),
      error: reject,
    }));
}
export async function parseFoodFile(file){return parseFoodRows(await readInventoryFile(file));}
export async function parseMasterFile(file){return parseMasterRows(await readInventoryFile(file));}
export async function parseInventory(file,sections,products,defaultSection='',fb=false){
  return parseInventoryRows(await readInventoryFile(file),sections,products,defaultSection,fb);
}
export function parseInventoryRows(range,sections,products,defaultSection='',fb=false){
  const [header = [], ...rows] = range;
  const columns = header.map(value => clean(value).replace(/^\uFEFF/,'').toLowerCase());
  if (!['name','category','unit'].every(name => columns.includes(name)) || !rows.length) throw new Error('importInvalid');
  const seen = new Set();
  const byName = new Map(sections.map(section => [section.name.toLowerCase(), section.id]));
  const result = [];
  for (const row of rows) {
    const entry = Object.fromEntries(columns.map((name, index) => [name, clean(row[index])]));
    if (!Object.values(entry).some(Boolean)) continue;
    const section = entry.section
      ? byName.get(entry.section.toLowerCase()) || sections.find(item => item.id === entry.section)?.id
      : defaultSection;
    const baseline = entry.quantity ? Number(entry.quantity) : undefined;
    if (!section || !entry.name || entry.name.length > 120 || !entry.category || entry.category.length > 80
      || !entry.unit || entry.unit.length > 40 || (entry.location || '').length > 100
      || (entry.barcode || '').length > 100
      || (baseline !== undefined && (!Number.isFinite(baseline) || baseline < 0 || baseline > 1000000))) throw new Error('importInvalid');
    const identify=fb?stockIdentity:identity;
    const key = identify(section, entry.barcode, entry.name);
    if (seen.has(key)) throw new Error('importInvalid');
    seen.add(key);
    const candidates=products.filter(item=>identify(item.section,item.barcode,item.name)===key);
    const existing=candidates.find(item=>!item.archived)||candidates[0];
    result.push({
      id: existing?.id || (fb?stableStockId(key):crypto.randomUUID()),
      baseline,
      fields: {
        name: entry.name, category: entry.category, unit: entry.unit, section,
        barcode: entry.barcode || '', location: entry.location || '',
        photo: existing?.photo || '', archived: existing?.archived || false,
        ...(existing?.countDate?{countDate:existing.countDate}:{}),
        ...(fb?fbFields(entry,existing):{notes:entry.notes??existing?.notes??''}),
      },
    });
  }
  if (!result.length) throw new Error('importInvalid');
  return result;
}
function identity(section, barcode, name) {
  return JSON.stringify([section, barcode || name.toLowerCase()]);
}
export function csv(rows) {
  return Papa.unparse(rows, { escapeFormulae: true });
}
export function download(filename, value, type) {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
