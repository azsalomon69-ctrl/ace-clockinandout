import * as XLSX from 'xlsx';
import '../../frontend/js/time-zones.js';
const zones=globalThis.ACETimeZones;
import '../../frontend/js/client-report-status.js';
const reportStatus=globalThis.ACEClientReportStatus;
import {assignedClientProjects,clientProjectIds} from './client-project-scope.js';
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
export function clientFilters(body = {}, exporting = false) {
 if(body.timeZone!==undefined&&!zones.valid(body.timeZone))return null;
 if(body.employeeIds!==undefined&&(!Array.isArray(body.employeeIds)||body.employeeIds.length>100||body.employeeIds.some(id=>!uuid(id))||body.employeeId!=null||body.reporting!=='PLANNED'))return null;
 if(body.employeeId!=null&&!uuid(body.employeeId))return null;
 if(body.sort!==undefined&&!['latest','oldest','name_asc','name_desc','worked_desc','worked_asc','attendance'].includes(body.sort))return null;
 if(body.view!==undefined&&!['shifts','employees'].includes(body.view))return null;
 const projects=body.projectIds === undefined ? null : body.projectIds;
 if(projects!==null&&(!Array.isArray(projects)||projects.length>100||projects.some(id=>!uuid(id))))return null;
 if(!day(body.from)||!day(body.to)||body.to<body.from||(Date.parse(body.to)-Date.parse(body.from))/86400000>366)return null;
 const status=body.status||null,page=body.page??1;
 if(body.reporting!==undefined&&body.reporting!=='PLANNED')return null;
 if(body.attendanceStatus!=null&&!['ON_TIME','LATE','NO_SHOW','UNSCHEDULED','PLANNED','WAITING','ON_SHIFT','NOT_ARRIVED','FINISHED_TODAY'].includes(body.attendanceStatus))return null;
 if(![null,'ACTIVE','COMPLETED'].includes(status)||!Number.isInteger(page)||page<1||page>100000)return null;
 return {p_projects:projects===null?null:[...new Set(projects)],p_from:body.from,p_to:body.to,p_status:status,p_page:exporting?1:page,p_size:exporting?10000:25,p_employee:body.employeeId||null,p_view:body.view||'shifts',...(body.timeZone?{p_time_zone:body.timeZone}:{}),...(body.employeeIds?.length?{p_employees:[...new Set(body.employeeIds.map(id=>id.toLowerCase()))],p_time_zone:body.timeZone||'Asia/Manila'}:{})};
}
export const safeSpreadsheetText = value => /^[\s\u0000-\u001f]*[=+\-@]/.test(String(value??'')) ? "'"+value : String(value??'');
export function registerClientRoutes(app,{db,authenticate,adminOnly,fail,audit}) {
 const errors=(res,error)=>{
  if(error?.status&&error.expose)return fail(res,error.status,error.message);
  if(/CLIENT_ACCESS_REQUIRED|PROJECT_ACCESS_DENIED/.test(error.message))return fail(res,403,'Client project access is unavailable. Refresh your dashboard');
  if(/INVALID_TIME_ZONE/.test(error.message))return fail(res,400,'Choose a supported location time zone.');
  if(/INVALID_FILTERS|INVALID_PROJECTS/.test(error.message))return fail(res,400,'Choose valid projects and a date range of up to 12 months');
  if(error.message.includes('CLIENT_UNAVAILABLE'))return fail(res,404,'Choose a client account');
  if(error.message.includes('EMPLOYEE_ASSIGNMENT_CONFLICT'))return fail(res,409,'Remove this account’s employee project assignment before granting client access');
  throw error;
 };
 const freshRead=async(req,args)=>{
  args={...args,p_projects:await clientProjectIds(db,req.profile,args.p_projects)};
  if(!args.p_projects.length)return {items:[],employee_options:[],total:0,employees:0,shifts:0,active:0,worked_seconds:0,page:args.p_page,pageSize:args.p_size};
  const planned=req.body.reporting==='PLANNED';
  const {data,error}=await db.rpc(args.p_employees?'client_attendance_v6':args.p_time_zone?(planned?'client_attendance_v5':'client_attendance_v2_tz'):(planned?'client_attendance_v4':'client_attendance_v2'),{p_actor:req.profile.id,...args,...(planned?{p_attendance:req.body.attendanceStatus||null,p_sort:req.body.sort||'latest'}:{})});
  if(error){if((planned||args.p_time_zone)&&/PGRST202|42883/.test(error.code||''))throw Object.assign(new Error('Attendance reporting is being updated. Please try again shortly.'),{status:503,expose:true});throw error;}
  return data;
 };
 app.get('/v1/client/projects',authenticate,async(req,res,next)=>{try{
  const data=await assignedClientProjects(db,req.profile);
  res.set('Cache-Control','no-store').json(data);
 }catch(e){try{errors(res,e);}catch(error){next(error);}}});
 app.post('/v1/client/employees/search',authenticate,async(req,res,next)=>{try{
  const body=req.body||{},projects=body.projectIds??null,search=body.search??'',page=body.page??1;
  if(body.history!==undefined&&typeof body.history!=='boolean')return fail(res,400,'Choose valid employee search options.');
  if((projects!==null&&(!Array.isArray(projects)||projects.length>100||projects.some(id=>!uuid(id))))||typeof search!=='string'||search.length>120||!Number.isInteger(page)||page<1||page>100000)return fail(res,400,'Choose valid projects, employee search and page');
  const scopedProjects=await clientProjectIds(db,req.profile,projects);
  if(!scopedProjects.length)return res.set('Cache-Control','no-store').json({items:[],total:0,page,pageSize:25});
  const {data,error}=await db.rpc(body.history?'client_report_employee_directory':'client_employee_directory',{p_actor:req.profile.id,p_projects:scopedProjects,p_search:search.trim(),p_page:page,p_size:25});
  if(error){if(body.history&&/PGRST202|42883/.test(error.code||''))return fail(res,503,'Employee report options are being updated. Please try again shortly.');return errors(res,error);}res.set('Cache-Control','no-store').json(data);
 }catch(e){try{errors(res,e);}catch(error){next(error);}}});
 app.post('/v1/client/attendance/search',authenticate,async(req,res,next)=>{try{
  const args=clientFilters(req.body);if(!args)return fail(res,400,'Choose valid projects, dates and page');
  const data=await freshRead(req,args);
  res.set('Cache-Control','no-store').json(data);
 }catch(e){try{errors(res,e);}catch(error){next(error);}}});
 app.post('/v1/client/attendance/export',authenticate,async(req,res,next)=>{try{
  const args=clientFilters(req.body,true);const format=req.body.format;
  const exportTimeZone=req.body.exportTimeZone??'Asia/Manila';
  if(!zones.valid(exportTimeZone))return fail(res,400,'Choose a valid location time zone.');
  const zoneLabel=zones.label(exportTimeZone)+' · '+exportTimeZone;
  if(!args||!['CSV','XLSX','PDF'].includes(format))return fail(res,400,'Choose PDF, CSV or Excel and valid filters');
  const data=await freshRead(req,args);
  if(data.total>10000)return fail(res,422,'Narrow the date range before exporting more than 10,000 shifts');
  const summary=args.p_view==='employees';
  const employeeScope=args.p_employees?args.p_employees.length+' selected employees':args.p_employee?'One selected employee':'All authorized employees';
  if(format==='PDF'){
   const detail=summary?await freshRead(req,{...args,p_view:'shifts'}):data;
   if(detail.total>10000)return fail(res,422,'Narrow the date range before exporting more than 10,000 shifts');
   await audit(req,'CLIENT_EXPORT','REPORT',null,'Exported authorized attendance as activity-based PDF');
   return res.set('Cache-Control','no-store').json({...data,export_view:args.p_view,employee_scope:employeeScope,from:args.p_from,to:args.p_to,exportTimeZone,history:args.p_status!=='ACTIVE',timeZone:args.p_time_zone||'Asia/Manila',activity_items:detail.items});
  }
  const planned=req.body.reporting==='PLANNED';
  const generatedAt=new Date().toISOString();
  const duration=value=>{const n=Math.max(0,Math.floor(Number(value)||0));return Math.floor(n/3600)+'h '+String(Math.floor(n%3600/60)).padStart(2,'0')+'m '+String(n%60).padStart(2,'0')+'s';};
  const rows=summary?[['Employee','Projects','Shifts','Working now','Worked seconds']]:[['Employee','Project','Clock in ('+zoneLabel+')','Clock out ('+zoneLabel+')','Worked seconds','Status','Recorded activities']];
  const time=value=>value?new Intl.DateTimeFormat('en-GB',{timeZone:exportTimeZone,day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true,timeZoneName:'shortOffset'}).format(new Date(value)).replace(/\b(am|pm)\b/g,value=>value.toUpperCase()):'';
  for(const row of data.items)if(summary)rows.push([safeSpreadsheetText(row.employee_name),safeSpreadsheetText((row.project_names||[]).join('; ')),row.shifts,row.active,row.worked_seconds]);else rows.push([safeSpreadsheetText(row.employee_name),safeSpreadsheetText(row.project_name),time(row.clock_in_at),time(row.clock_out_at),row.worked_seconds,row.clock_out_at?'Completed':'Active',safeSpreadsheetText((row.activities||[]).map(a=>a.description+' ['+time(a.started_at)+' – '+(a.ended_at?time(a.ended_at):'Active')+'] ('+(a.ended_at?Number(a.duration_seconds)||0:Math.max(0,Math.floor((Date.now()-Date.parse(a.started_at))/1000)))+' seconds)').join('; '))]);
  if(planned){const columns=summary?['Planned seconds','Late arrivals','Absences']:['Planned start ('+zoneLabel+')','Planned end ('+zoneLabel+')','Difference minutes','Attendance status'];rows[0].push(...columns);data.items.forEach((row,i)=>rows[i+1].push(...(summary?[row.planned_seconds||0,row.late||0,row.absences||0]:[time(row.planned_start_at),time(row.planned_end_at),row.difference_minutes??'',args.p_status!=='ACTIVE'?reportStatus.historyCode(row):(row.attendance_status||'')])));if(!summary)data.items.forEach((row,i)=>{if(!row.clock_in_at)rows[i+1][5]='Not clocked in';});}
  if(summary){rows[0].push('Export time zone');for(let i=1;i<rows.length;i++)rows[i].push(zoneLabel);}
  rows[0].push('Worked time (h m s)','Exported at ('+zoneLabel+')','Duration basis');
  data.items.forEach((row,i)=>rows[i+1].push(duration(row.worked_seconds),time(generatedAt),summary?(row.active?'Includes open shifts; provisional':'Recorded completed time'):(row.clock_in_at&&!row.clock_out_at?'Open shift; provisional':'Recorded time')));
  await audit(req,'CLIENT_EXPORT','REPORT',null,`Exported ${data.total} authorized shifts as ${format} (${exportTimeZone})`);
  res.set('Cache-Control','no-store').attachment('client-attendance-'+args.p_from+'-to-'+args.p_to+'.'+format.toLowerCase());
  if(format==='CSV')return res.type('text/csv').send('\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n'));
  const book=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols']=rows[0].map(label=>({wch:/activities/i.test(label)?70:/clock|planned start|planned end|exported at/i.test(label)?36:28}));
  sheet['!autofilter']={ref:XLSX.utils.encode_range({r:0,c:0},{r:Math.max(0,rows.length-1),c:rows[0].length-1})};
  XLSX.utils.book_append_sheet(book,sheet,'Attendance');
  const info=XLSX.utils.aoa_to_sheet([['ACE attendance export',''],['From (local date)',args.p_from],['To (local date, inclusive)',args.p_to],['Date filter zone',args.p_time_zone||'Asia/Manila'],['Timestamp zone',exportTimeZone],['Generated at',time(generatedAt)],['Rows exported',data.items.length],['View',summary?'Employee totals':'Shifts'],['Employee scope',employeeScope],['Duration units','Worked seconds are numeric; worked time includes hours, minutes and seconds.'],['Open shifts','Provisional; recorded hours may continue increasing until clock-out.'],['Scope','Only records authorized by the selected filters.']]);
  info['!cols']=[{wch:32},{wch:90}];XLSX.utils.book_append_sheet(book,info,'Report information');
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(XLSX.write(book,{type:'buffer',bookType:'xlsx'}));
 }catch(e){try{errors(res,e);}catch(error){next(error);}}});
 app.get('/v1/admin/client-access',authenticate,adminOnly,async(req,res,next)=>{try{
  const queries=[db.from('profiles').select('id,full_name,email,status,profile_picture_url').eq('role','CLIENT').is('permanently_deleted_at',null).order('full_name'),db.from('projects').select('id,name,is_active').order('name'),db.from('client_project_access').select('user_id,project_id,access_level').is('revoked_at',null)];
  const results=await Promise.all(queries);const error=results.find(r=>r.error)?.error;if(error)throw error;
  res.set('Cache-Control','no-store').json({clients:results[0].data,projects:results[1].data,access:results[2].data});
 }catch(e){next(e);}});
 app.put('/v1/admin/client-access/:id',authenticate,adminOnly,async(req,res,next)=>{try{
  const ids=req.body.projectIds;if(!uuid(req.params.id)||!Array.isArray(ids)||ids.length>100||ids.some(id=>!uuid(id)))return fail(res,400,'Choose valid projects');
  const {error}=await db.rpc('set_client_project_access',{p_actor:req.profile.id,p_client:req.params.id,p_projects:[...new Set(ids)],p_request:req.requestId});if(error)return errors(res,error);
  res.status(204).end();
 }catch(e){next(e);}});
}
