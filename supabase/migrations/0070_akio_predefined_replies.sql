-- Staging prerequisite for the predefined-answer chatbot.
-- Depends only on 0068_akio_conversations.sql, not the voice migration.
-- No new tables, voice features, provider credentials or changes to attendance.
begin;

create or replace function public.akio_append_provider_message(
  p_owner uuid, p_conversation uuid, p_request uuid, p_role text, p_content text
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare c public.akio_conversations; m public.akio_messages;
begin
  if p_owner is null or p_request is null
    or p_role is null or p_role not in ('user','assistant')
    or p_content is null or length(btrim(p_content)) not between 1 and 4000 then
    raise exception 'AKIO_INVALID_MESSAGE';
  end if;
  select * into c from public.akio_conversations
    where id = p_conversation and owner_id = p_owner for update;
  if not found then raise exception 'AKIO_NOT_FOUND'; end if;
  select * into m from public.akio_messages
    where conversation_id = c.id and client_message_id = p_request;
  if found then
    if m.role <> p_role or m.content <> btrim(p_content) then
      raise exception 'AKIO_REQUEST_CONFLICT';
    end if;
    return jsonb_build_object('message',to_jsonb(m),'inserted',false);
  end if;
  if c.archived then raise exception 'AKIO_ARCHIVED'; end if;
  update public.akio_conversations set next_message_order = next_message_order + 1
    where id = c.id returning * into c;
  insert into public.akio_messages
    (conversation_id,client_message_id,role,content,position,metadata)
    values (c.id,p_request,p_role,btrim(p_content),c.next_message_order,
      '{"input_source":"predefined_help"}'::jsonb) returning * into m;
  return jsonb_build_object('message',to_jsonb(m),'inserted',true);
end;
$$;

revoke all on function public.akio_append_provider_message(uuid,uuid,uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.akio_append_provider_message(uuid,uuid,uuid,text,text)
  to service_role;
notify pgrst, 'reload schema';
commit;

select jsonb_build_object(
  'reply_function_exists',to_regprocedure('public.akio_append_provider_message(uuid,uuid,uuid,text,text)') is not null,
  'service_can_save_replies',has_function_privilege('service_role','public.akio_append_provider_message(uuid,uuid,uuid,text,text)','EXECUTE'),
  'anonymous_cannot_save_replies',not has_function_privilege('anon','public.akio_append_provider_message(uuid,uuid,uuid,text,text)','EXECUTE'),
  'browser_role_cannot_save_replies',not has_function_privilege('authenticated','public.akio_append_provider_message(uuid,uuid,uuid,text,text)','EXECUTE')
) as akio_chatbot_setup;
