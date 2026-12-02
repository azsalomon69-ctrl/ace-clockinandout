-- ISOLATED LOCAL FIXTURES ONLY. Requires 0066. Never run on hosted databases.
\set ON_ERROR_STOP on
begin;
insert into profiles(id,full_name,email,role,status) select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 case n when 402 then 'Alice No Attendance' when 406 then 'Bob Shared' else 'Directory fixture '||n end,'directory-'||n||'@example.test',case when n=401 then 'CLIENT' else 'USER' end,'ACTIVE' from generate_series(401,406)n;
insert into projects(id,name,start_date) values('00000000-0000-4000-8000-000000000401','Visible project',current_date-1),('00000000-0000-4000-8000-000000000402','Private project',current_date-1);
insert into client_project_access(user_id,project_id) values('00000000-0000-4000-8000-000000000401','00000000-0000-4000-8000-000000000401');
insert into project_memberships(user_id,project_id,joined_at,left_at) select
 ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 case when n=403 then '00000000-0000-4000-8000-000000000402'::uuid else '00000000-0000-4000-8000-000000000401'::uuid end,
 now()-interval '1 day',case when n=404 then now()-interval '1 hour' else null end from generate_series(402,406)n;
insert into project_memberships(user_id,project_id,joined_at) values('00000000-0000-4000-8000-000000000406','00000000-0000-4000-8000-000000000402',now()-interval '1 day');
update profiles set permanently_deleted_at=now() where id='00000000-0000-4000-8000-000000000405';
do $$declare actor uuid:='00000000-0000-4000-8000-000000000401';r jsonb;begin
 r:=client_employee_directory(actor,null,'',1,1);if (r->>'total')::int<>2 or jsonb_array_length(r->'items')<>1 then raise exception 'Directory omitted no-attendance employees or pagination failed: %',r;end if;
 r:=client_employee_directory(actor,null,'ALICE');if (r->>'total')::int<>1 then raise exception 'Search failed';end if;
 r:=client_employee_directory(actor,null,'');if r::text like '%Private project%' or r::text like '%email%' then raise exception 'Directory exposed private fields or projects';end if;
 r:=client_employee_directory(actor,null,'%');if (r->>'total')::int<>0 then raise exception 'Search treated text as wildcard';end if;
 begin perform client_employee_directory(actor,array['00000000-0000-4000-8000-000000000402'::uuid]);raise exception 'Private project accepted';exception when raise_exception then if sqlerrm<>'PROJECT_ACCESS_DENIED' then raise;end if;end;
 update client_project_access set revoked_at=now() where user_id=actor;
 begin perform client_employee_directory(actor);raise exception 'Revoked directory read accepted';exception when raise_exception then if sqlerrm<>'CLIENT_ACCESS_REQUIRED' then raise;end if;end;
 if has_function_privilege('authenticated','public.client_employee_directory(uuid,uuid[],text,integer,integer)','EXECUTE') then raise exception 'Direct browser execution allowed';end if;
end $$;
rollback;
select 'PASS: no-attendance roster, search, pagination, current membership, privacy, revoked access' as result;
