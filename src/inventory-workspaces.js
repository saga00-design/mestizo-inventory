import { drinkSections } from './fb-stock.js';
// A food & beverage workspace is a separate stock ledger of the same venue.
// Reuse the existing Firestore permission and stock-count model, without moving legacy records.
export const isFB = row => row?.inventoryType==='fb' && typeof row.parentRestaurant==='string' && row.parentRestaurant.length>0;
export const venueId = row => isFB(row)?row.parentRestaurant:row?.id;
export const fbId = rid => 'fb-'+rid;
export function venueChoices(rows){
  const venues=new Map();
  for(const row of rows){
    const id=venueId(row);
    if(!id)continue;
    const old=venues.get(id);
    if(!old||!isFB(row))venues.set(id,{id,name:isFB(row)?row.venueName||row.name:row.name});
  }
  return [...venues.values()];
}
export function inventoryFor(rows,parent,type){
  return rows.find(row=>venueId(row)===parent && (type==='fb'?isFB(row):!isFB(row)));
}
export function venueWorkspace(rows,parent,preferred='equipment'){
  return inventoryFor(rows,parent,preferred)||inventoryFor(rows,parent,preferred==='fb'?'equipment':'fb');
}
export function starterSections(){
  return [{id:'food',name:'Food',department:'food'},...drinkSections];
}
