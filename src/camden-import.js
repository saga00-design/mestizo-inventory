// Private Camden inventory package generated from the two supplied Excel workbooks.
const invalid = () => { throw new Error('importInvalid'); };
const clean = (v,max) => typeof v === 'string' && v.trim().length && v.length <= max ? v.trim() : invalid();
export function validateCamden(data) {
  if (data?.schema !== 'mestizo-camden-inventory-v1' || data.restaurant !== 'Mestizo Camden' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(data.countDate) || !Array.isArray(data.sections) ||
      data.sections.length !== 2) invalid();
  const groups = new Map([['bar','Bar Inventory'],['kitchen','Kitchen Inventory']]);
  const seenSections = new Set(), seen = new Set();
  const sections = data.sections.map(section => {
    if (!groups.has(section.id) || seenSections.has(section.id) || section.name !== groups.get(section.id) ||
        !Array.isArray(section.items) || !section.items.length || section.items.length > 200) invalid();
    seenSections.add(section.id);
    const items = section.items.map(item => {
      const id = clean(item.id,120);
      if (!new RegExp('^camden-'+section.id+'-[0-9]+$').test(id) || seen.has(id)) invalid();
      seen.add(id);
      if (typeof item.photo !== 'string' || item.photo.length > 180000 ||
          (item.photo && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(item.photo))) invalid();
      if (item.stockCount !== null && (!Number.isSafeInteger(item.stockCount) || item.stockCount < 0 || item.stockCount > 1000000)) invalid();
      // Next counts are intentionally blank in the source; never silently import a future count as a baseline.
      if (item.nextCount !== null || typeof item.notes !== 'string' || item.notes.length > 1000) invalid();
      return {id, baseline:item.stockCount === null ? undefined : item.stockCount,
        fields:{name:clean(item.name,120),category:clean(item.category,80),unit:'each',
          section:'camden-'+section.id,location:'',barcode:'',photo:item.photo,notes:item.notes,
          countDate:data.countDate,archived:false}};
    });
    if (JSON.stringify(items).length > 750000) invalid();
    return {id:'camden-'+section.id,name:section.name,items};
  });
  return {countDate:data.countDate,sections,rows:sections.flatMap(s=>s.items)};
}
export async function readCamden(file) {
  if (!file || file.size > 5000000) invalid();
  return validateCamden(JSON.parse(await file.text()));
}
