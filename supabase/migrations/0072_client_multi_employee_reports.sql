-- STAGING ONLY. Combined employee filtering before totals, sorting and pagination.
-- Apply after 0071. No attendance, identity or project assignment data is changed.
begin;
do $migration$
declare definition text;boundary integer;old_filter text:='p_employee is null or user_id=p_employee';
 new_filter text:='((p_employees is null and (p_employee is null or user_id=p_employee)) or (p_employees is not null and user_id=any(p_employees)))';
begin
 definition:=pg_get_functiondef('public.client_attendance_v5(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text,text)'::regprocedure);
 definition:=replace(definition,E'\r\n',E'\n');
 if position(old_filter in definition)=0 or position('ace_iana_time_zones' in definition)=0 then raise exception 'Unknown timezone report definition; no changes applied';end if;
 definition:=replace(definition,'public.client_attendance_v5(','public.client_attendance_v6(');
 boundary:=position(E')\n RETURNS' in definition);
 if boundary=0 then raise exception 'Unknown report signature; no changes applied';end if;
 definition:=left(definition,boundary-1)||', p_employees uuid[] DEFAULT NULL::uuid[]'||substr(definition,boundary);
 definition:=replace(definition,old_filter,new_filter);
 definition:=replace(definition,E'begin\n',E'begin\n /* ace_multi_employee_reports */ if p_employees is not null and (cardinality(p_employees)=0 or cardinality(p_employees)>100 or array_position(p_employees,null) is not null or p_employee is not null) then raise exception ''INVALID_FILTERS'';end if;\n');
 execute definition;
 -- History selection also includes former staff, without changing the current Employees tab.
 definition:=pg_get_functiondef('public.client_employee_directory(uuid,uuid[],text,integer,integer)'::regprocedure);
 definition:=replace(definition,E'\r\n',E'\n');
 if position('and m.joined_at<=statement_timestamp() and (m.left_at is null or m.left_at>statement_timestamp())' in definition)=0 or position('p.role=''USER'' and p.status=''ACTIVE'' and p.permanently_deleted_at is null' in definition)=0 then raise exception 'Unknown employee directory definition; no changes applied';end if;
 definition:=replace(definition,'public.client_employee_directory(','public.client_report_employee_directory(');
 definition:=replace(definition,'and m.joined_at<=statement_timestamp() and (m.left_at is null or m.left_at>statement_timestamp())',
  'union select e.user_id,e.project_id from public.time_entries e where e.project_id=any(allowed) and e.deleted_at is null union select s.employee_id,s.project_id from public.planned_shifts s where s.project_id=any(allowed) and s.status<>''DRAFT''');
 definition:=replace(definition,'p.role=''USER'' and p.status=''ACTIVE'' and p.permanently_deleted_at is null','p.permanently_deleted_at is null');
 execute definition;
end $migration$;
revoke all on function public.client_attendance_v6(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text,text,uuid[]) from public,anon,authenticated;
grant execute on function public.client_attendance_v6(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text,text,uuid[]) to service_role;
revoke all on function public.client_report_employee_directory(uuid,uuid[],text,integer,integer) from public,anon,authenticated;
grant execute on function public.client_report_employee_directory(uuid,uuid[],text,integer,integer) to service_role;
notify pgrst,'reload schema';
commit;
select jsonb_build_object(
 'multi_employee_ready',to_regprocedure('public.client_attendance_v6(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text,text,uuid[])') is not null,
 'service_can_call',has_function_privilege('service_role','public.client_attendance_v6(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text,text,uuid[])','EXECUTE'),
 'browser_cannot_call',not has_function_privilege('authenticated','public.client_attendance_v6(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text,text,uuid[])','EXECUTE'),
 'report_directory_ready',to_regprocedure('public.client_report_employee_directory(uuid,uuid[],text,integer,integer)') is not null,
 'browser_cannot_call_directory',not has_function_privilege('authenticated','public.client_report_employee_directory(uuid,uuid[],text,integer,integer)','EXECUTE')
) as client_multi_employee_setup;
