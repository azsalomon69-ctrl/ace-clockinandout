-- STAGING ONLY. Adds timezone-aware read functions; preserves existing RPCs and data.
-- Apply manually after reviewing. No tables, attendance or stored timestamps change.
begin;

do $migration$
declare
 source_name text;
 target_name text;
 signature text;
 definition text;
 boundary integer;
begin
 for source_name,target_name,signature in values
  ('client_attendance_v4','client_attendance_v5','uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text'),
  ('client_attendance_v2','client_attendance_v2_tz','uuid,uuid[],date,date,text,integer,integer,uuid,text'),
  ('planning_board','planning_board_tz','uuid,uuid,date,date'),
  ('employee_shift_schedule','employee_shift_schedule_tz','uuid,date,date')
 loop
  if to_regprocedure('public.'||source_name||'('||signature||')') is null then
   raise exception 'Required function % is missing. No changes applied.',source_name;
  end if;
  definition:=pg_get_functiondef(('public.'||source_name||'('||signature||')')::regprocedure);
  definition:=replace(definition,E'\r\n',E'\n');
  if position('''Asia/Manila''' in definition)=0 then raise exception 'Unknown timezone definition for %. No changes applied.',source_name;end if;
  definition:=replace(definition,'public.'||source_name||'(','public.'||target_name||'(');
  definition:=replace(definition,'''Asia/Manila''','p_time_zone');
  boundary:=position(E')\n RETURNS' in definition);
  if boundary=0 then raise exception 'Unknown function signature for %. No changes applied.',source_name;end if;
  definition:=left(definition,boundary-1)||', p_time_zone text DEFAULT ''Asia/Manila''::text'||substr(definition,boundary);
  if position(E'begin\n' in definition)=0 then raise exception 'Unknown function body for %. No changes applied.',source_name;end if;
  definition:=replace(definition,E'begin\n',E'begin\n /* ace_iana_time_zones */ if p_time_zone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=p_time_zone) then raise exception ''INVALID_TIME_ZONE'';end if;\n');
  execute definition;
  execute format('revoke all on function public.%I(%s,text) from public,anon,authenticated',target_name,signature);
  execute format('grant execute on function public.%I(%s,text) to service_role',target_name,signature);
 end loop;
end $migration$;

notify pgrst,'reload schema';
commit;

select jsonb_build_object(
 'attendance_ready',to_regprocedure('public.client_attendance_v5(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text,text)') is not null,
 'planning_ready',to_regprocedure('public.planning_board_tz(uuid,uuid,date,date,text)') is not null,
 'employee_schedule_ready',to_regprocedure('public.employee_shift_schedule_tz(uuid,date,date,text)') is not null,
 'central_time_available',exists(select 1 from pg_catalog.pg_timezone_names where name='America/Chicago'),
 'browser_cannot_call',not has_function_privilege('authenticated','public.client_attendance_v5(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text,text)','EXECUTE'),
 'service_can_call',has_function_privilege('service_role','public.client_attendance_v5(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text,text)','EXECUTE')
) as client_timezone_setup;
