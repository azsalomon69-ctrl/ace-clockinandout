-- Production: resolve queued clock-out requests against an already closed shift.
begin;
create or replace function public.resolve_queued_clock_review(
  p_actor uuid, p_id uuid, p_decision text, p_reason text, p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid;
  v_case public.queued_clock_reviews;
  v_action public.queued_clock_actions;
  v_entry public.time_entries;
  v_schedule public.work_schedules;
  v_project uuid;
  v_entry_id uuid;
  v_dependency uuid;
  v_now timestamptz;
begin
  if not exists (select 1 from public.profiles
    where id = p_actor and role = 'ADMIN' and status = 'ACTIVE' and permanently_deleted_at is null)
  then return jsonb_build_object('status', 403, 'error', 'Administrator access required.'); end if;
  if p_decision is null or p_decision not in ('accepted', 'rejected') or nullif(trim(p_reason), '') is null
  then return jsonb_build_object('status', 400, 'error', 'A decision and reason are required.'); end if;

  select user_id into v_user from public.queued_clock_reviews where id = p_id;
  if not found then return jsonb_build_object('status', 404, 'error', 'Review was not found.'); end if;
  perform 1 from public.profiles where id = v_user for no key update;
  select * into strict v_case from public.queued_clock_reviews where id = p_id for update;
  if v_case.decision is not null
  then return jsonb_build_object('status', 409, 'error', 'This review was already resolved.'); end if;
  v_now := clock_timestamp();

  if p_decision = 'accepted' then
    if v_case.bucket = 'missing' or v_case.code = 'ACTION_PAYLOAD_MISMATCH'
    then return jsonb_build_object('status', 409, 'error', 'This case cannot apply an attendance change. Use the existing correction workflow when appropriate.'); end if;
    if not exists (select 1 from public.profiles where id = v_user and role = 'USER' and status = 'ACTIVE' and permanently_deleted_at is null)
    then return jsonb_build_object('status', 409, 'error', 'The employee is no longer active.'); end if;
    select * into strict v_action from public.queued_clock_actions where user_id = v_user and action_id = v_case.action_id;
    if v_action.status_code is distinct from 409 or v_action.tapped_at > v_now
    then return jsonb_build_object('status', 409, 'error', 'The tap cannot be applied at this time.'); end if;

    if v_action.payload->>'type' = 'clock_out' then
      v_entry_id := (v_action.payload->>'entryId')::uuid;
      v_dependency := (v_action.payload->>'clockInActionId')::uuid;
      if v_dependency is not null then
        select coalesce(a.response->'entry'->>'id', r.accepted_entry->>'id')::uuid into v_entry_id
          from public.queued_clock_actions a left join public.queued_clock_reviews r
            on r.user_id = a.user_id and r.action_id = a.action_id and r.decision = 'accepted'
          where a.user_id = v_user and a.action_id = v_dependency and a.payload->>'type' = 'clock_in';
      end if;
      select * into v_entry from public.time_entries where id = v_entry_id and user_id = v_user for update;
      if not found or v_entry.deleted_at is not null or (v_entry.clock_out_at is null and v_action.tapped_at < v_entry.clock_in_at)
      then return jsonb_build_object('status', 409, 'error', 'The shift cannot accept this tap. Use Correct time on the existing entry if a correction is warranted.'); end if;
      -- A closed shift already satisfies the employee's clock-out request.
      -- Resolve the pending receipt without overwriting corrected attendance or activities.
      if v_entry.clock_out_at is null then
        update public.time_entries set clock_out_at = v_action.tapped_at, final_note = v_action.payload->>'note'
          where id = v_entry_id returning * into v_entry;
      end if;
    else
      v_project := (v_action.payload->>'projectId')::uuid;
      perform 1 from public.time_entries where user_id = v_user and deleted_at is null
        and (clock_out_at is null or clock_out_at > v_action.tapped_at) for update;
      if found
      then return jsonb_build_object('status', 409, 'error', 'This tap overlaps an existing shift. Use the existing correction workflow if appropriate.'); end if;
      if v_project is not null and not exists (
        select 1 from public.user_projects up join public.projects p on p.id = up.project_id
        where up.user_id = v_user and up.project_id = v_project and p.is_active)
      then return jsonb_build_object('status', 409, 'error', 'The requested project is no longer available to this employee.'); end if;
      select w.* into v_schedule from public.work_schedules w
        join public.user_schedule_assignments a on a.schedule_id = w.id where a.user_id = v_user;
      insert into public.time_entries (user_id, project_id, clock_in_at, schedule_id, schedule_type,
        scheduled_start_time, scheduled_end_time, target_seconds, scheduled_weekdays)
        values (v_user, v_project, v_action.tapped_at, v_schedule.id, v_schedule.schedule_type,
          v_schedule.start_time, v_schedule.end_time, v_schedule.daily_elapsed_minutes * 60, v_schedule.scheduled_weekdays)
        on conflict (user_id) where clock_out_at is null do nothing returning * into v_entry;
      if not found
      then return jsonb_build_object('status', 409, 'error', 'An active shift already exists.'); end if;
    end if;
  end if;

  if p_decision = 'accepted' and v_action.received_at - v_action.tapped_at > interval '10 minutes'
    and not v_entry.queued_clock_synced_late then
    update public.time_entries set queued_clock_synced_late = true where id = v_entry.id returning * into v_entry;
  end if;

  update public.queued_clock_reviews set decision = p_decision, decision_reason = p_reason,
    decided_at = v_now, decided_by = p_actor,
    accepted_entry = case when p_decision = 'accepted' then to_jsonb(v_entry) end
    where id = p_id returning * into v_case;
  insert into public.audit_logs (user_id, action, entity_type, entity_id, description, request_id)
    values (p_actor, upper(p_decision) || '_QUEUED_CLOCK_REVIEW', 'QUEUED_CLOCK_REVIEW', p_id,
      p_reason || case when v_entry.id is not null then ' (time entry ' || v_entry.id || ')' else '' end, p_request_id);
  return jsonb_build_object('status', 200, 'review', to_jsonb(v_case));
end;
$$;
commit;
