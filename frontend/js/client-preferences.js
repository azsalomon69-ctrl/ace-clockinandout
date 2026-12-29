// Only account-scoped display preferences are stored. Attendance and access are always fetched.
(() => {
 const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
 const choose=(value,values,fallback)=>values.includes(value)?value:fallback;
 const zone=value=>globalThis.ACETimeZones?.normalize(value)||'Asia/Manila';
 const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
 const normalize=value=>{
  const data=value&&typeof value==='object'&&value.version===1?value:{};
  const result={version:1,lastPage:choose(data.lastPage,['today','history','employees'],'today'),exportTimeZone:zone(data.exportTimeZone),displayTimeZone:zone(data.displayTimeZone),pages:{}};
  for(const page of ['today','history','employees']){
   const saved=data.pages?.[page];if(!saved||typeof saved!=='object')continue;
   const settings={employeeIds:Array.isArray(saved.employeeIds)?[...new Set(saved.employeeIds.filter(uuid).map(id=>id.toLowerCase()))].slice(0,100):uuid(saved.employeeId)&&page==='history'?[saved.employeeId.toLowerCase()]:[],projectIds:Array.isArray(saved.projectIds)?[...new Set(saved.projectIds.filter(uuid))].slice(0,100):[],employeeId:uuid(saved.employeeId)?saved.employeeId:null,
    attendanceStatus:choose(saved.attendanceStatus,page==='history'?['','LATE','NO_SHOW','PLANNED','ON_SHIFT']:['','ON_TIME','LATE','NO_SHOW','UNSCHEDULED','PLANNED','WAITING','ON_SHIFT','NOT_ARRIVED','FINISHED_TODAY'],''),
    view:choose(saved.view,['shifts','employees'],'shifts'),sort:choose(saved.sort,['latest','oldest','name_asc','name_desc','worked_desc','worked_asc','attendance'],'latest'),
    period:choose(saved.period,['today','yesterday','week','month','last-month','custom'],'month'),search:typeof saved.search==='string'?saved.search.trim().slice(0,120):''};
   if(settings.period==='custom'&&date(saved.from)&&date(saved.to)&&saved.to>=saved.from&&(Date.parse(saved.to)-Date.parse(saved.from))/86400000<=366){settings.from=saved.from;settings.to=saved.to;}
   else if(settings.period==='custom')settings.period='month';
   result.pages[page]=settings;
  }
  return result;
 };
 const key=owner=>uuid(owner)?'ace_client_preferences_v1:'+owner:null;
 window.ACEClientPreferences={
  read(owner){try{const name=key(owner);return normalize(name?JSON.parse(localStorage.getItem(name)||'null'):null);}catch{return normalize(null);}},
  write(owner,value){const clean=normalize(value);try{const name=key(owner);if(name)localStorage.setItem(name,JSON.stringify(clean));}catch{}return clean;}
 };
})();
