-- Part 5 verification: READ ONLY. Run in STAGING SQL Editor. No rows or schema are changed.
-- One JSON result avoids the editor row limit. The scheduler must have completed a run.
-- Expect READY and passed=true on every row. MISSING means investigate that item.
with required_functions(part, signature) as (values
 ('Client access','public.client_projects(uuid)'),
 ('Part 1 filters and totals','public.client_attendance_v2(uuid,uuid[],date,date,text,integer,integer,uuid,text)'),
 ('Part 2 projects and campaigns','public.project_management_summary(uuid)'),
 ('Part 3 memberships','public.change_project_memberships(uuid,uuid,jsonb,boolean,uuid)'),
 ('Part 3 CSV preview','public.preview_project_memberships(uuid,jsonb)'),
 ('Part 4 managers','public.set_project_manager(uuid,uuid,uuid,text,boolean,uuid)'),
 ('Part 4 permission checks','public.project_manager_allowed(uuid,uuid,boolean)'),
 ('Part 5 planning board','public.planning_board(uuid,uuid,date,date)'),
 ('Part 5 save shifts','public.save_planned_shifts(uuid,uuid,jsonb,uuid)'),
 ('Part 5 publication','public.change_planned_shift_status(uuid,uuid,uuid[],boolean,uuid)'),
 ('Availability','public.save_shift_availability(uuid,uuid,timestamp with time zone,timestamp with time zone,text,text,boolean)'),
 ('Employee schedule','public.employee_shift_schedule(uuid,date,date)'),
 ('Part 6 reporting','public.client_attendance_v3(uuid,uuid[],date,date,text,integer,integer,uuid,text,text)'),
 ('Part 9 comparisons','public.attendance_plan_details(uuid,uuid[])')
), functions as (
 select part, signature, to_regprocedure(signature)::oid as oid from required_functions
), required_tables(name) as (values
 ('client_project_access'),('project_memberships'),('shift_planning_settings'),
 ('shift_templates'),('planned_shifts'),('employee_availability'),('shift_notifications')
), required_columns(relation,name) as (values
 ('projects','type'),('projects','status'),('projects','start_date'),('projects','end_date'),
 ('projects','color'),('projects','client_name'),('projects','department_id'),
 ('client_project_access','access_level'),('time_entries','planned_shift_id')
), required_triggers(relation,name) as (values
 ('projects','guard_project_history'),('time_entries','guard_project_clock_in'),
 ('user_projects','keep_project_membership_history'),
 ('time_entries','zz_link_planned_attendance'),('time_entries','sync_planned_attendance')
), checks as (
 select part || ': installed' as check_name, oid is not null as passed from functions
 union all
 select part || ': API execution', coalesce(has_function_privilege('service_role',oid,'EXECUTE'),false) from functions
 union all
 select part || ': direct execution blocked', oid is not null and not coalesce(has_function_privilege('anon',oid,'EXECUTE'),true) and not coalesce(has_function_privilege('authenticated',oid,'EXECUTE'),true) from functions
 union all
 select name || ': table and RLS', coalesce(c.relrowsecurity,false)
 from required_tables r left join pg_class c on c.oid=to_regclass('public.'||r.name)
 union all
 select relation||'.'||name||': column', exists(select 1 from information_schema.columns c where c.table_schema='public' and c.table_name=r.relation and c.column_name=r.name) from required_columns r
 union all
 select relation||'.'||name||': active trigger', exists(select 1 from pg_trigger t where t.tgrelid=to_regclass('public.'||r.relation) and t.tgname=r.name and not t.tgisinternal and t.tgenabled<>'D') from required_triggers r
 union all
 select 'CLIENT role',exists(select 1 from pg_enum e join pg_type t on t.oid=e.enumtypid join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' and t.typname='user_role' and e.enumlabel='CLIENT')
 union all
 select 'Part 8 notification patch',coalesce(position('ace_notifications_v2' in pg_get_functiondef(to_regprocedure('public.save_planned_shifts(uuid,uuid,jsonb,uuid)')))>0,false)
 union all
 select 'Part 8 unread counts',coalesce(position('unread_updates' in pg_get_functiondef(to_regprocedure('public.employee_shift_schedule(uuid,date,date)')))>0,false)
 union all
 select 'Part 9 removal synchronization',exists(select 1 from pg_trigger where tgrelid=to_regclass('public.time_entries') and tgname='sync_planned_attendance' and (tgtype&8)=8 and tgenabled<>'D')
 union all
 select 'One attendance entry per planned shift',exists(select 1 from pg_index where indexrelid=to_regclass('public.time_entries_planned_shift_unique') and indisunique and indisvalid)
)
, extra_checks as (
 select 'Automatic no-shows: function installed' as check_name,to_regprocedure('public.mark_overdue_planned_shifts()') is not null as passed
 union all select 'Automatic no-shows: browser and API execution blocked',
  coalesce(not has_function_privilege('anon',to_regprocedure('public.mark_overdue_planned_shifts()'),'EXECUTE') and not has_function_privilege('authenticated',to_regprocedure('public.mark_overdue_planned_shifts()'),'EXECUTE') and not has_function_privilege('service_role',to_regprocedure('public.mark_overdue_planned_shifts()'),'EXECUTE'),false)
 union all select 'Expired draft removal: installed',coalesce(position('ace_expired_draft_removal' in pg_get_functiondef(to_regprocedure('public.change_planned_shift_status(uuid,uuid,uuid[],boolean,uuid)')))>0,false)
 union all select 'Audit: structured details',exists(select 1 from information_schema.columns where table_schema='public' and table_name='audit_logs' and column_name='details')
 union all select 'Audit: detail enrichment enabled',exists(select 1 from pg_trigger where tgrelid=to_regclass('public.audit_logs') and tgname='enrich_business_audit_event' and tgenabled<>'D')
 union all select 'Cron: extension enabled',exists(select 1 from pg_extension where extname='pg_cron')
 union all select 'Cron: one active no-show job every minute',case when to_regclass('cron.job') is null then false else
  ((xpath('/table/row/passed/text()',query_to_xml($query$
   select count(*)=1 and coalesce(bool_and(active and schedule='* * * * *' and command='select public.mark_overdue_planned_shifts();'),false) as passed
   from cron.job where jobname='ace-planned-shift-no-shows'
  $query$,true,false,'')))[1]::text)::boolean end
 union all select 'Cron: latest completed run succeeded within five minutes',case when to_regclass('cron.job_run_details') is null then false else
  ((xpath('/table/row/passed/text()',query_to_xml($query$
   select coalesce((select d.status='succeeded' and d.end_time>now()-interval '5 minutes'
    from cron.job_run_details d join cron.job j on j.jobid=d.jobid where j.jobname='ace-planned-shift-no-shows'
    and d.end_time is not null order by d.start_time desc limit 1),false) as passed
  $query$,true,false,'')))[1]::text)::boolean end
), all_checks as (select * from checks union all select * from extra_checks)
select jsonb_build_object(
 'release_status',case when bool_and(coalesce(passed,false)) then 'READY' else 'CHECK REQUIRED' end,
 'passed',count(*) filter(where passed),'total',count(*),
 'needs_attention',coalesce(jsonb_agg(check_name order by check_name) filter(where not coalesce(passed,false)),'[]'::jsonb),
 'checks',jsonb_agg(jsonb_build_object('check',check_name,'passed',coalesce(passed,false)) order by check_name)
) as staging_readiness from all_checks;
