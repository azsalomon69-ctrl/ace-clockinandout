-- LOCAL FIXTURES ONLY. Never run on hosted databases. Requires 0050, 0065 and 0067.
\set ON_ERROR_STOP on
begin;
insert into profiles(id,full_name,role,status) select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'Employee '||lpad(n::text,4,'0'),case when n=800 then 'CLIENT' else 'USER' end,'ACTIVE' from generate_series(800,832)n;
insert into projects(id,name) values('00000000-0000-4000-8000-000000000800','Visible'),('00000000-0000-4000-8000-000000000899','Private');
insert into client_project_access(user_id,project_id) values('00000000-0000-4000-8000-000000000800','00000000-0000-4000-8000-000000000800');
insert into time_entries(id,user_id,project_id,clock_in_at,clock_out_at,duration_seconds) select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'00000000-0000-4000-8000-000000000800',now()-make_interval(mins=>n-790),now()-interval '1 minute',(n-800)*60 from generate_series(801,830)n;
insert into time_entries(user_id,project_id,clock_in_at,clock_out_at,duration_seconds) values('00000000-0000-4000-8000-000000000831','00000000-0000-4000-8000-000000000899',now()-interval '1 hour',now(),99999);
insert into planned_shifts(project_id,employee_id,start_at,end_at,status) values('00000000-0000-4000-8000-000000000800','00000000-0000-4000-8000-000000000832',now()-interval '2 hours',now()+interval '6 hours','PUBLISHED');
do $$declare actor uuid:='00000000-0000-4000-8000-000000000800';today date:=(now() at time zone 'Asia/Manila')::date;r jsonb;old jsonb;sort text;begin
 old:=client_attendance_v3(actor,null,today-1,today+1,null,1,25,null,'shifts',null);
 r:=client_attendance_v4(actor,null,today-1,today+1,null,1,25,null,'shifts',null,'latest');
 if r<>old then raise exception 'Default changed report calculations or visibility';end if;
 r:=client_attendance_v4(actor,null,today-1,today+1,null,1,5,null,'shifts',null,'worked_desc');
 if (r->>'total')::int<>31 or (r->'items'->0->>'worked_seconds')::int<>1800 then raise exception 'Sorting did not happen before pagination: %',r;end if;
 r:=client_attendance_v4(actor,null,today-1,today+1,null,2,5,null,'shifts',null,'worked_desc');
 if (r->'items'->0->>'worked_seconds')::int<>1500 then raise exception 'Second page incorrectly sorted';end if;
 r:=client_attendance_v4(actor,null,today-1,today+1,null,1,5,null,'employees',null,'worked_desc');
 if (r->'items'->0->>'worked_seconds')::int<>1800 then raise exception 'Employee totals not globally sorted';end if;
 foreach sort in array array['latest','oldest','name_asc','name_desc','worked_desc','worked_asc','attendance'] loop
  r:=client_attendance_v4(actor,null,today-1,today+1,null,1,5,null,'shifts',null,sort);
  if (r->>'worked_seconds')::int<>(old->>'worked_seconds')::int or r->'attendance_counts'<>old->'attendance_counts' then raise exception 'Sorting changed totals or quick counts';end if;
 end loop;
 r:=client_attendance_v4(actor,null,today-1,today+1,null,1,5,null,'shifts',null,'attendance');
 if r->'items'->0->>'attendance_status'<>'NO_SHOW' then raise exception 'Attendance priority ignored';end if;
 begin perform client_attendance_v4(actor,null,today-1,today+1,null,1,5,null,'shifts',null,'invalid');raise exception 'Accepted invalid sorting';exception when raise_exception then if sqlerrm<>'INVALID_FILTERS' then raise;end if;end;
 update client_project_access set revoked_at=now() where user_id=actor;
 begin perform client_attendance_v4(actor,null,today-1,today+1,null,1,5,null,'shifts',null,'latest');raise exception 'Allowed revoked actor';exception when raise_exception then if sqlerrm<>'CLIENT_ACCESS_REQUIRED' then raise;end if;end;
end $$;
rollback;
select 'PASS: full-result sorting, stable pagination, employee totals, unchanged counts/calculations, validation and revoked access' as result;
