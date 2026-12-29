// Shared, dependency-free IANA timezone rules for browser views and server validation.
(() => {
 const defaultZone='Asia/Manila';
 const valid=zone=>{
  if(typeof zone!=='string'||zone.length>100||!(zone==='UTC'||/^[A-Za-z_]+(?:\/[A-Za-z0-9_+.-]+)+$/.test(zone)))return false;
  try{new Intl.DateTimeFormat('en',{timeZone:zone});return true;}catch{return false;}
 };
 const normalize=zone=>valid(zone)?zone:defaultZone;
 const label=zone=>({'Asia/Manila':'Philippine time','Asia/Jerusalem':'Israel time','America/Chicago':'Texas / US Central Time','America/Denver':'US Mountain Time','UTC':'UTC'}[zone]||zone.replaceAll('_',' '));
 const formatters=new Map();
 const parts=(value,zone=defaultZone)=>{
  zone=normalize(zone);
  if(!formatters.has(zone))formatters.set(zone,new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}));
  const p=Object.fromEntries(formatters.get(zone).formatToParts(new Date(value)).map(p=>[p.type,p.value]));
  return {date:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute,second:p.second};
 };
 const clock=(value,zone=defaultZone)=>new Intl.DateTimeFormat('en-US',{timeZone:normalize(zone),hour:'numeric',minute:'2-digit',hour12:true}).format(new Date(value));
 // Resolve the actual offset at this date, including fractional offsets and DST.
 const instant=(date,time,zone=defaultZone,disambiguation='reject')=>{
  if(!valid(zone)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Choose a valid local date, time and time zone.');
  const naive=Date.parse(date+'T'+time+':00Z');
  if(!Number.isFinite(naive)||new Date(naive).toISOString().slice(0,10)!==date)throw Error('Choose a valid calendar date.');
  const offsets=new Set();
  for(let h=-48;h<=48;h+=6){const at=naive+h*3600000,p=parts(at,zone);offsets.add(Date.parse(p.date+'T'+p.time+':'+p.second+'Z')-at);}
  const candidates=[...offsets].map(offset=>naive-offset).filter(at=>{const p=parts(at,zone);return p.date===date&&p.time===time;}).sort((a,b)=>a-b);
  if(!candidates.length)throw Error('This local time does not exist because the clocks change. Choose another time.');
  if(candidates.length>1&&!['earlier','later'].includes(disambiguation))throw Error('This local time occurs twice when the clocks go back. Choose the first or second occurrence.');
  return new Date(disambiguation==='later'?candidates.at(-1):candidates[0]).toISOString();
 };
 // Some locations change clocks at midnight or skip a calendar date entirely.
 const dayStart=(date,zone=defaultZone)=>{
  try{return instant(date,'00:00',zone,'earlier');}catch(error){
   if(!/does not exist/.test(error.message))throw error;
   const naive=Date.parse(date+'T00:00:00Z');let low=naive-36*3600000,high=naive+36*3600000;
   while(high-low>1000){const mid=Math.floor((low+high)/2000)*1000;if(parts(mid,zone).date>=date)high=mid;else low=mid;}
   return new Date(high).toISOString();
  }
 };
 const interval=(date,start,end,zone,startOccurrence='reject',endOccurrence='reject')=>{
  const startAt=instant(date,start,zone,startOccurrence);
  // A second occurrence can follow the first even when its wall clock is earlier.
  if(end<=start&&endOccurrence==='later'){
   try{const endAt=instant(date,end,zone,endOccurrence);if(Date.parse(endAt)>Date.parse(startAt))return {startAt,endAt};}catch{}
  }
  const endDate=end<=start?new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString().slice(0,10):date;
  const endAt=instant(endDate,end,zone,endOccurrence);
  if(Date.parse(endAt)<=Date.parse(startAt))throw Error('The end must be after the start. Check the repeated-hour choices.');
  return {startAt,endAt};
 };
 const options=()=>[...new Set([defaultZone,'America/Chicago','Asia/Jerusalem','UTC',...(Intl.supportedValuesOf?Intl.supportedValuesOf('timeZone'):['America/New_York','America/Denver','America/Los_Angeles','America/Sao_Paulo','Europe/London','Europe/Paris','Africa/Johannesburg','Asia/Dubai','Asia/Kolkata','Asia/Tokyo','Australia/Sydney','Pacific/Auckland'])])];
 const populate=(select,selected=defaultZone)=>{
  if(!select)return;
  const zones=options();selected=normalize(selected);if(!zones.includes(selected))zones.push(selected);
  select.replaceChildren(...zones.map(zone=>{const option=document.createElement('option');option.value=zone;option.textContent=label(zone)+(label(zone)===zone.replaceAll('_',' ')?'':' — '+zone);return option;}));
  select.value=selected;select._aceSelectRefresh?.();
 };
 const key=owner=>typeof owner==='string'&&/^[0-9a-f-]{36}$/i.test(owner)?'ace_time_zone_v1:'+owner:null;
 const read=(owner,fallback=defaultZone)=>{try{return normalize((key(owner)?localStorage.getItem(key(owner)):null)??fallback);}catch{return normalize(fallback);}};
 const save=(owner,zone)=>{if(valid(zone)&&key(owner))try{localStorage.setItem(key(owner),zone);}catch{}};
 globalThis.ACETimeZones=Object.freeze({defaultZone,valid,normalize,label,parts,clock,instant,dayStart,interval,options,populate,read,save});
})();
