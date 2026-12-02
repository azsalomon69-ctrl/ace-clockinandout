-- LOCAL FIXTURES ONLY. Requires the planning schema and 0064. Never run on hosted data.
\set ON_ERROR_STOP on
begin;
insert into profiles(id,full_name,role,status,email) values('00000000-0000-4000-8000-000000000201','Draft admin','ADMIN','ACTIVE','draft-admin@example.test');
insert into projects(id,name,start_date) values('00000000-0000-4000-8000-000000000201','Draft test',current_date-1);
insert into planned_shifts(id,project_id,employee_id,start_at,end_at,status,created_by) values
('00000000-0000-4000-8000-000000000202','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000201',now()-interval '1 hour',now()+interval '7 hours','DRAFT','00000000-0000-4000-8000-000000000201'),
('00000000-0000-4000-8000-000000000203','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000201',now()-interval '1 hour',now()+interval '7 hours','PUBLISHED','00000000-0000-4000-8000-000000000201');
do $$declare actor uuid:='00000000-0000-4000-8000-000000000201';draft uuid:='00000000-0000-4000-8000-000000000202';published uuid:='00000000-0000-4000-8000-000000000203';begin
 perform change_planned_shift_status(actor,actor,array[draft],false);
 if not exists(select 1 from planned_shifts where id=draft and status='CANCELLED') then raise exception 'Expired draft remained stuck';end if;
 if exists(select 1 from shift_notifications where shift_id=draft) then raise exception 'Unpublished draft notified employee';end if;
 begin perform change_planned_shift_status(actor,actor,array[published],false);raise exception 'Started published shift cancelled';exception when raise_exception then if sqlerrm<>'SHIFT_ALREADY_STARTED' then raise;end if;end;
 if not exists(select 1 from audit_logs where entity_id=draft and action='CANCEL_SHIFT') then raise exception 'Missing audit';end if;
end $$;
rollback;
select 'PASS: expired draft removable, started published shift protected, no employee notification, cancellation audited' as result;
