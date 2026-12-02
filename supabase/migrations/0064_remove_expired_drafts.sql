-- STAGING only: allow removal of an unpublished draft after its start time.
-- Published/started attendance remains protected; existing manager and audit checks remain.
begin;
do $patch$
declare definition text;
 old_guard text:='if s.start_at<=clock_timestamp() or s.status not in (''DRAFT'',''PUBLISHED'') then raise exception ''SHIFT_ALREADY_STARTED'';end if;';
 new_guard text:='/* ace_expired_draft_removal */ if s.status not in (''DRAFT'',''PUBLISHED'') or (s.status=''PUBLISHED'' and s.start_at<=clock_timestamp()) then raise exception ''SHIFT_ALREADY_STARTED'';end if;';
begin
 definition:=pg_get_functiondef('public.change_planned_shift_status(uuid,uuid,uuid[],boolean,uuid)'::regprocedure);
 if position('ace_expired_draft_removal' in definition)=0 then
  if position(old_guard in definition)=0 then raise exception 'Unknown shift cancellation function; no changes applied';end if;
  execute replace(definition,old_guard,new_guard);
 end if;
end $patch$;
commit;
select 'READY' as status,position('ace_expired_draft_removal' in pg_get_functiondef('public.change_planned_shift_status(uuid,uuid,uuid[],boolean,uuid)'::regprocedure))>0 as expired_draft_removal;
