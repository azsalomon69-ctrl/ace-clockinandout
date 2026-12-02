begin;

-- Rebase only a single completed activity whose boundaries exactly match its
-- completed shift. Preserve all descriptive/project fields and the activity ID.
create or replace function public.rebase_full_shift_activity(
  p_activities jsonb, p_old_in timestamptz, p_old_out timestamptz,
  p_new_in timestamptz, p_new_out timestamptz
) returns jsonb language plpgsql immutable set search_path=public as $$
begin
  if coalesce(jsonb_typeof(p_activities),'null') <> 'array' then return p_activities; end if;
  if p_old_out is null or p_new_in is null or p_new_out is null
    or p_new_out < p_new_in or jsonb_array_length(p_activities) <> 1
    or (p_activities->0->>'started_at')::timestamptz is distinct from p_old_in
    or (p_activities->0->>'ended_at')::timestamptz is distinct from p_old_out then
    return p_activities;
  end if;
  return jsonb_build_array((p_activities->0) || jsonb_build_object(
    'started_at', p_new_in, 'ended_at', p_new_out,
    'duration_seconds', greatest(0, extract(epoch from (p_new_out-p_new_in))::bigint)
  ));
end;
$$;
revoke all on function public.rebase_full_shift_activity(jsonb,timestamptz,timestamptz,timestamptz,timestamptz) from public, anon, authenticated;

-- Patch the installed definitions without replacing unrelated production or
-- staging behavior. Abort the entire migration if an unknown version is found.
do $patch$
declare
  definition text;
  target text;
  replacement text;
begin
  definition := pg_get_functiondef('public.admin_correct_entry(uuid,uuid,timestamptz,timestamptz)'::regprocedure);
  if position('rebase_full_shift_activity' in definition)=0 then
    target := 'set clock_in_at = p_clock_in, clock_out_at = p_clock_out';
    if position(target in definition)=0 then
      raise exception 'Unsupported admin_correct_entry definition; no changes applied';
    end if;
    replacement := target || ', activities = public.rebase_full_shift_activity(entry.activities,entry.clock_in_at,entry.clock_out_at,p_clock_in,p_clock_out)';
    execute replace(definition,target,replacement);
  end if;

  definition := pg_get_functiondef('public.finish_project_activities()'::regprocedure);
  if position('rebase_full_shift_activity' in definition)=0 then
    target := 'if new.clock_in_at is distinct from old.clock_in_at and jsonb_array_length(old.activities)>0 then';
    if position(target in definition)=0 then
      raise exception 'Unsupported activity protection definition; no changes applied';
    end if;
    replacement := $guard$
  -- The correction RPC supplies the exact recalculated activity. Other changes
  -- still pass through the existing activity protection below.
  if (new.clock_in_at is distinct from old.clock_in_at or new.clock_out_at is distinct from old.clock_out_at)
    and old.clock_out_at is not null and new.clock_out_at is not null
    and new.activities is distinct from old.activities
    and new.activities = public.rebase_full_shift_activity(old.activities,old.clock_in_at,old.clock_out_at,new.clock_in_at,new.clock_out_at) then
    return new;
  end if;
  $guard$ || target;
    execute replace(definition,target,replacement);
  end if;
end;
$patch$;
notify pgrst,'reload schema';
commit;

select 'READY' as release_status,
  position('rebase_full_shift_activity' in pg_get_functiondef('public.admin_correct_entry(uuid,uuid,timestamptz,timestamptz)'::regprocedure))>0 as correction_installed,
  position('rebase_full_shift_activity' in pg_get_functiondef('public.finish_project_activities()'::regprocedure))>0 as activity_guard_installed;
