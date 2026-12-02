-- Part 4: run in STAGING Supabase SQL Editor, as postgres. Requires 0049 and 0052.
-- Supabase Cron continues without Render or an open browser. Re-running keeps one job.
begin;
create extension if not exists pg_cron with schema pg_catalog;
create index if not exists planned_shifts_no_show_due_idx on public.planned_shifts(start_at,id) where status='PUBLISHED';
create or replace function public.mark_overdue_planned_shifts()
returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 grace integer;
 marked integer;
 run_at timestamptz:=statement_timestamp();
begin
 select grace_minutes into strict grace from public.shift_planning_settings where id;
 -- Lock in stable order and skip rows currently being clocked into or edited.
 -- Attendance triggers can still move a NO_SHOW to IN_PROGRESS/COMPLETED later.
 with due as (
  select s.id from public.planned_shifts s
  where s.status='PUBLISHED' and s.start_at<run_at-make_interval(mins=>grace)
   and not exists(select 1 from public.time_entries e where e.planned_shift_id=s.id
     and e.deleted_at is null and e.user_id=s.employee_id and e.project_id=s.project_id)
  order by s.start_at,s.id limit 1000 for update of s skip locked
 ), changed as (
  update public.planned_shifts s set status='NO_SHOW',updated_at=run_at
  from due where s.id=due.id and s.status='PUBLISHED'
  returning s.id,s.employee_id,s.project_id
 ), logged as (
  insert into public.audit_logs(user_id,action,entity_type,entity_id,description)
  select null,'AUTO_MARK_NO_SHOW','PLANNED_SHIFT',s.id,
   format('Marked %s as a no-show for %s after the %s-minute grace period',
    coalesce(p.full_name,'Employee'),coalesce(c.name,'Project'),grace)
  from changed s left join public.profiles p on p.id=s.employee_id
   left join public.projects c on c.id=s.project_id returning id
 ) select count(*)::integer into marked from logged;
 return marked;
end $$;
-- Only the database scheduler/owner may call this; never expose a global write RPC.
revoke all on function public.mark_overdue_planned_shifts() from public,anon,authenticated,service_role;
grant execute on function public.mark_overdue_planned_shifts() to postgres;
select cron.schedule('ace-planned-shift-no-shows','* * * * *','select public.mark_overdue_planned_shifts();');
commit;
select case when count(*)=1 and bool_and(active and schedule='* * * * *') then 'READY' else 'CHECK REQUIRED' end as status,
 count(*)=1 as single_job,coalesce(bool_and(active),false) as scheduled,
 not has_function_privilege('authenticated','public.mark_overdue_planned_shifts()','EXECUTE') as employee_access_blocked
from cron.job where jobname='ace-planned-shift-no-shows';
