// Only business fields are retained. Never copy a request body or auth headers.
const fields = ['name','description','fullName','role','departmentId','projectId','scheduleId','joinedOn','leftOn','type','status','startDate','endDate','start_date','end_date','client_name','department_id','color','startTime','endTime','scheduleType','dailyElapsedMinutes','scheduledWeekdays','note','remark','reason','decision','email','fileName','fileType','reportType','dateFrom','dateTo','from','to','projectIds','employeeId','view','reporting','attendanceStatus','exportMode','clockInAt','clockOutAt','format','max_shift_hours','min_rest_hours','weekly_hours','grace_minutes'];
const clean = value => value === null || ['string','number','boolean'].includes(typeof value) ? value : Array.isArray(value) && value.every(item => item === null || ['string','number','boolean'].includes(typeof item)) ? value : undefined;
export function auditRequestDetails(req) {
  const inputs = {};
  for (const key of fields) {
    if (!Object.hasOwn(req.body || {}, key)) continue;
    const value = clean(req.body[key]);
    if (value !== undefined) inputs[key] = value;
  }
  const filters = {};
  for (const key of ['projectId','userId','status','exportMode']) {
    const value = clean(req.body?.filters?.[key]);
    if (value !== undefined) filters[key] = value;
  }
  if (Object.keys(filters).length) inputs.filters = filters;
  const targets = {};
  for (const key of ['id','projectId','userId','template','availability']) if (req.params?.[key]) targets[key] = String(req.params[key]);
  return { ...(Object.keys(inputs).length ? {inputs} : {}), ...(Object.keys(targets).length ? {targets} : {}) };
}

const recordFields = ['id','name','description','type','status','start_date','end_date','client_name','department_id','color','email','role','schedule_type','start_time','end_time','daily_elapsed_minutes','scheduled_weekdays','date_from','date_to','report_type','total_records'];
export function auditRecordDetails(record) {
  return Object.fromEntries(recordFields.filter(key => Object.hasOwn(record || {},key)).map(key => [key,record[key]]));
}

// Keep ordinary auditing/exporting operational during the schema rollout.
// A missing details column is the only error eligible for a legacy retry.
export async function recoverLegacyAuditInsert(db, result, event) {
  if (!['PGRST204','42703'].includes(result?.error?.code) || !/\bdetails\b/i.test(result.error.message || '')) return result;
  const {details, ...legacy} = event;
  return db.from('audit_logs').insert(legacy);
}
