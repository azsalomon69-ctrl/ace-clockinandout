begin;
alter table public.audit_logs add column if not exists details jsonb not null default '{}'::jsonb;

-- Allowlisted business state only; auth, tokens, storage URLs and sessions are excluded.
create or replace function public.audit_business_snapshot(p_table text,p_row jsonb)
returns jsonb language sql immutable set search_path=public as $$
 select coalesce(jsonb_object_agg(key,case when key='filters' then (select coalesce(jsonb_object_agg(f.key,f.value),'{}'::jsonb) from jsonb_each(case when jsonb_typeof(value)='object' then value else '{}'::jsonb end) f where f.key in ('projectId','userId','status','exportMode','period')) else value end),'{}'::jsonb) from jsonb_each(coalesce(p_row,'{}'::jsonb))
 where key=any(case p_table
 when 'profiles' then array['id','full_name','email','role','status','department_id','permanently_deleted_at']
 when 'time_entries' then array['id','user_id','project_id','clock_in_at','clock_out_at','duration_seconds','final_note','user_note','activities','deleted_at','manual_created_by','manual_reason','overtime_approved_seconds','overtime_approved_at','stopped_by_at']
 when 'projects' then array['id','name','description','type','status','start_date','end_date','client_name','department_id','color','is_active']
 when 'planned_shifts' then array['id','project_id','employee_id','start_at','end_at','status','note','recurrence_id']
 when 'work_schedules' then array['id','name','schedule_type','start_time','end_time','daily_elapsed_minutes','scheduled_weekdays']
 when 'departments' then array['id','name','description']
 when 'project_memberships' then array['id','project_id','user_id','joined_at','left_at']
 when 'client_project_access' then array['user_id','project_id','access_level','granted_at','revoked_at']
 when 'employee_availability' then array['id','employee_id','start_at','end_at','type','note']
 when 'shift_templates' then array['id','project_id','name','start_time','end_time']
 when 'shift_planning_settings' then array['id','max_shift_hours','min_rest_hours','weekly_hours','grace_minutes']
 when 'queued_clock_reviews' then array['id','user_id','action_id','bucket','code','decision','decision_reason','decided_at']
 when 'invitations' then array['id','email','role','department_id','status','expires_at']
 when 'reports' then array['id','report_type','date_from','date_to','filters','total_records']
 else array[]::text[] end);
$$;

-- A transaction-local buffer enriches the existing atomic RPC audit records.
-- It is consumed by the next matching audit insert, never shared across requests.
create or replace function public.capture_business_audit_change()
returns trigger language plpgsql security definer set search_path=public as $$
declare before_data jsonb;after_data jsonb;subject jsonb;entity text;key text;context jsonb;
begin
 before_data:=case when tg_op='INSERT' then null else public.audit_business_snapshot(tg_table_name,to_jsonb(old)) end;
 after_data:=case when tg_op='DELETE' then null else public.audit_business_snapshot(tg_table_name,to_jsonb(new)) end;
 if before_data is not distinct from after_data then return null;end if;
 subject:=coalesce(after_data,before_data);
 entity:=case tg_table_name when 'profiles' then 'PROFILE' when 'time_entries' then 'TIME_ENTRY'
 when 'projects' then 'PROJECT' when 'planned_shifts' then 'PLANNED_SHIFT' when 'work_schedules' then 'SCHEDULE'
 when 'departments' then 'DEPARTMENT' when 'employee_availability' then 'AVAILABILITY'
 when 'shift_planning_settings' then 'SETTINGS' when 'queued_clock_reviews' then 'QUEUED_CLOCK_REVIEW'
 when 'reports' then 'REPORT' when 'invitations' then 'INVITATION' else 'PROJECT' end;
 key:=entity||':'||case when tg_table_name in ('project_memberships','client_project_access','shift_templates') then subject->>'project_id'
 when tg_table_name='shift_planning_settings' then '' else subject->>'id' end;
 if key is null then return null;end if;
 context:=coalesce(nullif(current_setting('ace.audit_changes',true),'')::jsonb,'{}'::jsonb);
 context:=jsonb_set(context,array[key],coalesce(context->key,'[]'::jsonb)||jsonb_build_array(jsonb_build_object('table',tg_table_name,'operation',tg_op,'before',before_data,'after',after_data)));
 perform set_config('ace.audit_changes',context::text,true);
 return null;
end;
$$;

create or replace function public.enrich_business_audit_event()
returns trigger language plpgsql security definer set search_path=public as $$
declare context jsonb;key text;actor jsonb;snapshot jsonb;table_name text;
begin
 context:=coalesce(nullif(current_setting('ace.audit_changes',true),'')::jsonb,'{}'::jsonb);
 key:=new.entity_type||':'||coalesce(new.entity_id::text,'');
 select jsonb_build_object('id',p.id,'name',p.full_name,'email',p.email,'role',p.role) into actor from public.profiles p where p.id=new.user_id;
 new.details:=coalesce(new.details,'{}'::jsonb)||jsonb_strip_nulls(jsonb_build_object('actor',actor));
 if context?key then
   new.details:=new.details||jsonb_build_object('changes',context->key);
   perform set_config('ace.audit_changes',(context-key)::text,true);
 else
   table_name:=case new.entity_type when 'PROFILE' then 'profiles' when 'TIME_ENTRY' then 'time_entries' when 'PROJECT' then 'projects'
   when 'PLANNED_SHIFT' then 'planned_shifts' when 'SCHEDULE' then 'work_schedules' when 'DEPARTMENT' then 'departments'
   when 'AVAILABILITY' then 'employee_availability' when 'QUEUED_CLOCK_REVIEW' then 'queued_clock_reviews'
   when 'REPORT' then 'reports' when 'INVITATION' then 'invitations' end;
   if table_name is not null and new.entity_id is not null and to_regclass('public.'||table_name) is not null then
     execute format('select public.audit_business_snapshot(%L,to_jsonb(t)) from public.%I t where id=$1',table_name,table_name) into snapshot using new.entity_id;
     if snapshot is not null then new.details:=new.details||jsonb_build_object('record',snapshot);end if;
   end if;
 end if;
 return new;
end;
$$;

do $install$
declare tab text;definition text;
begin
 foreach tab in array array['profiles','time_entries','projects','planned_shifts','work_schedules','departments','project_memberships','client_project_access','employee_availability','shift_templates','shift_planning_settings','queued_clock_reviews','invitations','reports'] loop
  if to_regclass('public.'||tab) is not null then
   execute format('drop trigger if exists capture_business_audit_change on public.%I',tab);
   execute format('create trigger capture_business_audit_change after insert or update or delete on public.%I for each row execute function public.capture_business_audit_change()',tab);
  end if;
 end loop;
 -- Availability changes previously had no audit event. Keep evidence atomic.
 if to_regprocedure('public.save_shift_availability(uuid,uuid,timestamptz,timestamptz,text,text,boolean)') is not null then
  definition:=pg_get_functiondef('public.save_shift_availability(uuid,uuid,timestamptz,timestamptz,text,text,boolean)'::regprocedure);
  if position('DELETE_AVAILABILITY' in definition)=0 then
   if position('return p_id;' in definition)=0 or position('return result;' in definition)=0 then raise exception 'Unknown availability function; installation rolled back';end if;
   definition:=replace(definition,'return p_id;','insert into public.audit_logs(user_id,action,entity_type,entity_id,description) values(p_actor,''DELETE_AVAILABILITY'',''AVAILABILITY'',p_id,''Removed availability'');return p_id;');
   definition:=replace(definition,'return result;','insert into public.audit_logs(user_id,action,entity_type,entity_id,description) values(p_actor,case when p_id is null then ''CREATE_AVAILABILITY'' else ''UPDATE_AVAILABILITY'' end,''AVAILABILITY'',result,''Saved availability'');return result;');
   execute definition;
  end if;
 end if;
end;
$install$;
drop trigger if exists enrich_business_audit_event on public.audit_logs;
create trigger enrich_business_audit_event before insert on public.audit_logs for each row execute function public.enrich_business_audit_event();
revoke all on function public.audit_business_snapshot(text,jsonb) from public,anon,authenticated;
revoke all on function public.capture_business_audit_change() from public,anon,authenticated;
revoke all on function public.enrich_business_audit_event() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
select 'READY' as release_status,
 exists(select 1 from information_schema.columns where table_schema='public' and table_name='audit_logs' and column_name='details') as details_installed,
 exists(select 1 from pg_trigger where tgrelid='public.audit_logs'::regclass and tgname='enrich_business_audit_event') as enrichment_installed;
