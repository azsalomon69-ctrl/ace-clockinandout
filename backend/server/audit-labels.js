const uuidPattern = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/ig;
const idsIn = value => String(value || '').match(uuidPattern) || [];
function savedNames(event) {
 const names = new Map();
 const add = row => { if(row?.id && (row.full_name || row.name || row.email)) names.set(String(row.id).toLowerCase(),row.full_name || row.name || row.email); };
 add(event.details?.record);
 for(const change of event.details?.changes || []) { add(change.before);add(change.after); }
 return names;
}
export function readableAuditDescription(event, references = new Map()) {
 const original = String(event.description || '');
 if (/^Synced queued clock action [0-9a-f-]+$/i.test(original)) {
  return /^CLOCK_OUT(?:\s|$)/.test(event.action) ? 'Clock-out confirmed from a saved device request.' : /^CLOCK_IN(?:\s|$)/.test(event.action) ? 'Clock-in confirmed from a saved device request.' : 'Saved clock request confirmed.';
 }
 const stored = savedNames(event);
 return original.replace(uuidPattern,id=>stored.get(id.toLowerCase()) || references.get(id.toLowerCase()) || 'Unavailable record');
}
function detailReferenceIds(value) {
 if(!value || typeof value!=='object')return [];
 return Object.entries(value).flatMap(([key,item])=>['user_id','employee_id','project_id','userId','employeeId','projectId','projectIds','department_id','departmentId','schedule_id','scheduleId'].includes(key)?idsIn(item):typeof item==='object'?detailReferenceIds(item):[]);
}
export async function resolveAuditLabels(db, result) {
 const items=Array.isArray(result)?result:result.items || [];
 const ids=[...new Set(items.flatMap(event=>[...idsIn(event.description),...idsIn(event.entity_id),...detailReferenceIds(event.details)]).map(id=>id.toLowerCase()))];
 const references=new Map();
 const evidenceText=JSON.stringify(items.map(event=>event.details || {}));
 const extraTables=[...(/department_id|departmentId/.test(evidenceText)?['departments']:[]),...(/schedule_id|scheduleId/.test(evidenceText)?['work_schedules']:[])];
 for(let start=0;start<ids.length;start+=100) {
  const batch=ids.slice(start,start+100);
  const lookups=await Promise.allSettled([
   db.from('profiles').select('id,full_name,email').in('id',batch),
   db.from('projects').select('id,name').in('id',batch),
   ...extraTables.map(table=>db.from(table).select('id,name').in('id',batch))
  ]);
  for(const lookup of lookups)if(lookup.status==='fulfilled'&&!lookup.value.error)for(const row of lookup.value.data || [])references.set(row.id.toLowerCase(),row.full_name || row.name || row.email || 'Unnamed account');
 }
 const enriched=items.map(event=>({...event,display_description:readableAuditDescription(event,references),reference_names:Object.fromEntries(new Map([...references,...savedNames(event)]))}));
 return Array.isArray(result)?enriched:{...result,items:enriched};
}

export async function auditNameSearch(db, search) {
 if(!search)return [];
 const lookups=await Promise.allSettled([
  db.from('profiles').select('id').or('full_name.ilike.%'+search+'%,email.ilike.%'+search+'%').limit(50),
  db.from('projects').select('id').ilike('name','%'+search+'%').limit(50)
 ]);
 return [...new Set(lookups.flatMap(result=>result.status==='fulfilled'&&!result.value.error?(result.value.data||[]).map(row=>row.id):[]))];
}
