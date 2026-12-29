// History vocabulary is presentation only: no record, duration or source status changes.
(() => {
 const removed=Object.freeze(['ON_TIME','WAITING','FINISHED_TODAY','UNSCHEDULED','NOT_ARRIVED']);
 const labels=Object.freeze({ON_TIME:'On time',LATE:'Late',NO_SHOW:'No-show',UNSCHEDULED:'Unscheduled',PLANNED:'Scheduled',WAITING:'Not arrived',ON_SHIFT:'On shift',COMPLETED:'Completed',UNKNOWN:'—'});
 const historyCode=row=>{
  if(row.attendance_status&&!removed.includes(row.attendance_status))return row.attendance_status;
  return row.clock_in_at?(row.clock_out_at?'COMPLETED':'ON_SHIFT'):row.planned_start_at?'PLANNED':'UNKNOWN';
 };
 const label=(row,history=true)=>labels[history?historyCode(row):row.attendance_status]||'—';
 globalThis.ACEClientReportStatus=Object.freeze({removed,labels,historyCode,label});
})();
