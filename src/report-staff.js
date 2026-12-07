import {progressOf} from './stock-ledger.js';
export function displayName(uid,staff=[],names=[],unknown='Name not set',unassigned='Unassigned'){
 if(!uid)return unassigned;
 return names.find(p=>p.id===uid)?.name||staff.find(p=>p.id===uid)?.name||unknown;
}
export function countScope(rows,department=''){
 const scoped=rows.filter(r=>!department||r.department===department),departments=new Map(),employees=new Map();
 function add(map,key,row){const v=map.get(key)||{key,done:0,total:0};v.total++;if(typeof row.current==='number')v.done++;v.percent=Math.round(v.done/v.total*100);map.set(key,v);}
 for(const r of scoped){if(r.missing)continue;add(departments,r.department,r);add(employees,r.assignee||'',r);}
 return {rows:scoped,progress:progressOf(scoped),departments:[...departments.values()],employees:[...employees.values()]};
}
