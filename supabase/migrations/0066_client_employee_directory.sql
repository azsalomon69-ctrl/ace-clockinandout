-- STAGING: current employees in authorized projects, independent of attendance.
begin;
create or replace function public.client_employee_directory(p_actor uuid,p_projects uuid[] default null,p_search text default '',p_page integer default 1,p_size integer default 25)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare allowed uuid[]; result jsonb;
begin
 if not exists(select 1 from public.profiles where id=p_actor and role in ('CLIENT','USER') and status='ACTIVE' and permanently_deleted_at is null) then raise exception 'CLIENT_ACCESS_REQUIRED';end if;
 if p_search is null or length(p_search)>120 or p_page is null or p_page<1 or p_page>100000 or p_size is null or p_size<1 or p_size>100 then raise exception 'INVALID_FILTERS';end if;
 select coalesce(array_agg(project_id),'{}'::uuid[]) into allowed from public.client_project_access where user_id=p_actor and revoked_at is null;
 if cardinality(allowed)=0 then raise exception 'CLIENT_ACCESS_REQUIRED';end if;
 if p_projects is not null and (array_position(p_projects,null) is not null or not(p_projects<@allowed)) then raise exception 'PROJECT_ACCESS_DENIED';end if;
 allowed:=coalesce(p_projects,allowed);
 with members as (
  select distinct m.user_id,m.project_id from public.project_memberships m where m.project_id=any(allowed)
   and m.joined_at<=statement_timestamp() and (m.left_at is null or m.left_at>statement_timestamp())
 ), employees as (
  select p.id as user_id,p.full_name as employee_name,p.profile_picture_url as employee_picture_url,
   array_agg(distinct c.name order by c.name) as project_names
  from members m join public.profiles p on p.id=m.user_id join public.projects c on c.id=m.project_id
  where p.role='USER' and p.status='ACTIVE' and p.permanently_deleted_at is null
   and (btrim(p_search)='' or position(lower(btrim(p_search)) in lower(coalesce(p.full_name,'')))>0)
  group by p.id,p.full_name,p.profile_picture_url
 ), page_rows as (select * from employees order by employee_name,user_id limit p_size offset ((p_page::bigint-1)*p_size))
 select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(r) order by employee_name,user_id) from page_rows r),'[]'::jsonb),
  'total',(select count(*) from employees),'page',p_page,'pageSize',p_size) into result;
 return result;
end $$;
revoke all on function public.client_employee_directory(uuid,uuid[],text,integer,integer) from public,anon,authenticated;
grant execute on function public.client_employee_directory(uuid,uuid[],text,integer,integer) to service_role;
commit;
select 'READY' as status,to_regprocedure('public.client_employee_directory(uuid,uuid[],text,integer,integer)') is not null as directory_installed,
 has_function_privilege('service_role','public.client_employee_directory(uuid,uuid[],text,integer,integer)','EXECUTE') as api_allowed,
 not has_function_privilege('authenticated','public.client_employee_directory(uuid,uuid[],text,integer,integer)','EXECUTE') as direct_access_blocked;
