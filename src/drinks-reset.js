// Limit a reset to the three agreed drinks locations, never Food or equipment.
const drinkNames=new Set(['bar 1','bar 2','bodega esquina']);
export function drinksLocation(section){
 return drinkNames.has(String(section?.name||'').trim().toLowerCase());
}
export function drinksResetPlan(sections,products){
 const ids=new Set(sections.filter(drinksLocation).map(s=>s.id));
 return products.filter(p=>!p.archived&&ids.has(p.section));
}
