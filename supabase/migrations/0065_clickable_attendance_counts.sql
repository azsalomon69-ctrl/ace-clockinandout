-- STAGING: full-result quick filters and stable attendance counts. No attendance is changed.
begin;
do $patch$
declare definition text;
 old_values text:='''ON_TIME'',''LATE'',''NO_SHOW'',''UNSCHEDULED'',''PLANNED'',''WAITING''';
 old_scope text:='(p_attendance is null or attendance_status=p_attendance)';
 new_scope text:='/* ace_attendance_quick_filters */ (p_attendance is null or attendance_status=p_attendance or (p_attendance=''ON_SHIFT'' and clock_in_at is not null and clock_out_at is null) or (p_attendance=''NOT_ARRIVED'' and clock_in_at is null and attendance_status<>''NO_SHOW'') or (p_attendance=''FINISHED_TODAY'' and (clock_out_at at time zone ''Asia/Manila'')::date=today))';
 counts text:='''attendance_counts'',(select jsonb_build_object(''ON_SHIFT'',count(*) filter(where clock_in_at is not null and clock_out_at is null),''NOT_ARRIVED'',count(*) filter(where clock_in_at is null and attendance_status<>''NO_SHOW''),''LATE'',count(*) filter(where attendance_status=''LATE''),''NO_SHOW'',count(*) filter(where attendance_status=''NO_SHOW''),''FINISHED_TODAY'',count(*) filter(where (clock_out_at at time zone ''Asia/Manila'')::date=today)) from dated where p_employee is null or user_id=p_employee),''employee_options'',coalesce';
begin
 definition:=pg_get_functiondef('public.client_attendance_v3(uuid,uuid[],date,date,text,integer,integer,uuid,text,text)'::regprocedure);
 if position('ace_attendance_quick_filters' in definition)=0 then
  if position(old_values in definition)=0 or position(old_scope in definition)=0 or position('''employee_options'',coalesce' in definition)=0 then raise exception 'Unknown attendance report function; no changes applied';end if;
  definition:=replace(definition,old_values,old_values||',''ON_SHIFT'',''NOT_ARRIVED'',''FINISHED_TODAY''');
  definition:=replace(definition,old_scope,new_scope);
  definition:=replace(definition,'''employee_options'',coalesce',counts);
  execute definition;
 end if;
end $patch$;
commit;
select 'READY' as status,position('ace_attendance_quick_filters' in pg_get_functiondef('public.client_attendance_v3(uuid,uuid[],date,date,text,integer,integer,uuid,text,text)'::regprocedure))>0 as quick_filters_installed;
