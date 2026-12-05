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
