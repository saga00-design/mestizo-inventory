// Keep route selection per authenticated user. Never store inventory or credentials here.
export function preferredRestaurant(restaurants, savedId) {
  return restaurants.find(r=>r.id===savedId)?.id ||
    restaurants.find(r=>r.inventoryType!=='fb'&&String(r.name||'').trim().toLowerCase()==='mestizo camden')?.id || restaurants.find(r=>r.inventoryType!=='fb')?.id || restaurants[0]?.id;
}
export function catalogueGroups(sections, products, archived=false) {
  if(archived)return [{id:'removed',items:products}];
  const groups=sections.map(s=>({...s,items:products.filter(p=>p.section===s.id)}));
  const known=new Set(sections.map(s=>s.id));
  const unassigned=products.filter(p=>!known.has(p.section));
  if(unassigned.length)groups.push({id:'unassigned',items:unassigned,unassigned:true});
  return groups;
}

// Derive equipment filters from real section IDs, not hard-coded catalogue data.
export function equipmentTabs(sections,products){
 const active=products.filter(p=>!p.archived),known=new Set(sections.map(s=>s.id)),tabs=sections.filter(s=>!s.archived).map(s=>({id:s.id,name:s.name,count:active.filter(p=>p.section===s.id).length}));
 const rank=s=>/^bar inventory$/i.test(s.name)?0:/^kitchen inventory$/i.test(s.name)?1:2;
 tabs.sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name));
 const unknown=active.filter(p=>!known.has(p.section)).length;
 if(unknown)tabs.push({id:'__unassigned__',name:'',count:unknown});
 return tabs;
}
export function selectedEquipment(sections,products,requested){
 const tabs=equipmentTabs(sections,products);return tabs.find(t=>t.id===requested)?.id||tabs[0]?.id||'';
}
export function equipmentMatches(item,section,sections){
 return !section||(section==='__unassigned__'?!sections.some(s=>s.id===item.section):item.section===section);
}
