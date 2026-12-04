-- STAGING ONLY: read-only sorting before pagination; no attendance records are changed.
begin;
do $patch$
declare
 definition text;
 shift_order text:=$order$case when p_sort='oldest' then coalesce(clock_in_at,planned_start_at) end asc,
 case when p_sort='name_asc' then lower(employee_name) end asc,
 case when p_sort='name_desc' then lower(employee_name) end desc,
 case when p_sort='worked_desc' then worked_seconds end desc,
 case when p_sort='worked_asc' then worked_seconds end asc,
 case when p_sort='attendance' then case attendance_status when 'NO_SHOW' then 1 when 'LATE' then 2 when 'WAITING' then 3 when 'PLANNED' then 4 when 'ON_TIME' then 5 else 6 end end asc,
 coalesce(clock_in_at,planned_start_at) desc,id$order$;
 summary_order text:=$order$case when p_sort='name_desc' then lower(employee_name) end desc,
 case when p_sort='worked_desc' then worked_seconds end desc,
 case when p_sort='worked_asc' then worked_seconds end asc,
 lower(employee_name),user_id$order$;
begin
 definition:=pg_get_functiondef('public.client_attendance_v3(uuid,uuid[],date,date,text,integer,integer,uuid,text,text)'::regprocedure);
 if position('ace_attendance_quick_filters' in definition)=0 or position('p_attendance text DEFAULT NULL::text)' in definition)=0
  or position('page_rows as(select * from scoped order by coalesce(clock_in_at,planned_start_at) desc,id limit' in definition)=0
  or position('summary_rows as(select * from summaries order by employee_name,user_id limit' in definition)=0
  or position('jsonb_agg(to_jsonb(r) order by coalesce(clock_in_at,planned_start_at) desc,id)' in definition)=0
  or position('jsonb_agg(to_jsonb(r) order by employee_name,user_id)' in definition)=0 then
  raise exception 'Unknown attendance report function; no changes applied. Apply 0065 first.';
 end if;
 definition:=replace(definition,'public.client_attendance_v3(','public.client_attendance_v4(');
 definition:=replace(definition,'p_attendance text DEFAULT NULL::text)','p_attendance text DEFAULT NULL::text, p_sort text DEFAULT ''latest''::text)');
 definition:=replace(definition,'begin','begin'||chr(10)||' /* ace_client_full_sort */ if p_sort is null or p_sort not in (''latest'',''oldest'',''name_asc'',''name_desc'',''worked_desc'',''worked_asc'',''attendance'') then raise exception ''INVALID_FILTERS''; end if;');
 definition:=replace(definition,'page_rows as(select * from scoped order by coalesce(clock_in_at,planned_start_at) desc,id limit','page_rows as(select * from scoped order by '||shift_order||' limit');
 definition:=replace(definition,'jsonb_agg(to_jsonb(r) order by coalesce(clock_in_at,planned_start_at) desc,id)','jsonb_agg(to_jsonb(r) order by '||shift_order||')');
 definition:=replace(definition,'summary_rows as(select * from summaries order by employee_name,user_id limit','summary_rows as(select * from summaries order by '||summary_order||' limit');
 definition:=replace(definition,'jsonb_agg(to_jsonb(r) order by employee_name,user_id)','jsonb_agg(to_jsonb(r) order by '||summary_order||')');
 execute definition;
end $patch$;
revoke all on function public.client_attendance_v4(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.client_attendance_v4(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
select 'READY' as status,
 position('ace_client_full_sort' in pg_get_functiondef('public.client_attendance_v4(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text)'::regprocedure))>0 as sorting_installed,
 has_function_privilege('service_role','public.client_attendance_v4(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text)','EXECUTE') as api_allowed,
 not has_function_privilege('authenticated','public.client_attendance_v4(uuid,uuid[],date,date,text,integer,integer,uuid,text,text,text)','EXECUTE') as direct_access_blocked;
