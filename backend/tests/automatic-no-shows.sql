-- ISOLATED LOCAL FIXTURES ONLY. Never run on hosted databases.
-- Requires the scheduler function and planned attendance lifecycle triggers installed.
\set ON_ERROR_STOP on
begin;
insert into projects values('00000000-0000-4000-8000-000000000001','Test campaign');
insert into profiles select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'Employee '||n from generate_series(11,19)n;
insert into planned_shifts
select ('00000000-0000-4000-8000-'||lpad((n+100)::text,12,'0'))::uuid,
 ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'00000000-0000-4000-8000-000000000001',
 now()+case n when 12 then interval '-5 minutes' when 13 then interval '1 hour' else interval '-20 minutes' end,
 now()+interval '8 hours',case n when 14 then 'DRAFT' when 15 then 'CANCELLED' when 16 then 'IN_PROGRESS' when 17 then 'COMPLETED' else 'PUBLISHED' end,now()
from generate_series(11,19)n;
-- Insert valid attendance through the actual lifecycle triggers for employee 18.
insert into time_entries values(gen_random_uuid(),'00000000-0000-4000-8000-000000000018','00000000-0000-4000-8000-000000000001',now()-interval '10 minutes',null,null,null);
do $$declare n integer;begin
 n:=mark_overdue_planned_shifts();if n<>2 then raise exception 'Expected two due shifts, got %',n;end if;
 if (select count(*) from planned_shifts where status='NO_SHOW')<>2 then raise exception 'Unexpected statuses changed';end if;
 if exists(select 1 from planned_shifts where employee_id in ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013') and status<>'PUBLISHED') then raise exception 'Grace/future shift changed';end if;
 if (select count(*) from audit_logs where action='AUTO_MARK_NO_SHOW')<>2 then raise exception 'Audit missing';end if;
 if mark_overdue_planned_shifts()<>0 then raise exception 'Job is not idempotent';end if;
 if has_function_privilege('authenticated','public.mark_overdue_planned_shifts()','EXECUTE') then raise exception 'Employee can run global job';end if;
end $$;
-- Late clock-in remains possible after the scheduled no-show update.
insert into time_entries values(gen_random_uuid(),'00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001',now(),null,null,null);
do $$begin
 if not exists(select 1 from planned_shifts where employee_id='00000000-0000-4000-8000-000000000011' and status='IN_PROGRESS') then raise exception 'Late arrival failed to recover no-show';end if;
end $$;
update time_entries set clock_out_at=now()+interval '1 hour' where user_id='00000000-0000-4000-8000-000000000011';
do $$begin
 if not exists(select 1 from planned_shifts where employee_id='00000000-0000-4000-8000-000000000011' and status='COMPLETED') then raise exception 'Late arrival could not complete';end if;
end $$;
rollback;
select 'PASS: due/grace/future/draft/cancelled/active/completed/audit/idempotence/permissions/late arrival/clock-out' as result;
