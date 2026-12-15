-- Akio Part 3. Apply manually to staging only after review.
-- No retention interval or audio storage is introduced.
begin;
create table public.akio_conversations (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id) on delete restrict,
 title text not null default 'New conversation' check(length(btrim(title)) between 1 and 120),
 archived boolean not null default false,
 next_message_order bigint not null default 0 check(next_message_order>=0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.akio_messages (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.akio_conversations(id) on delete restrict,
 client_message_id uuid not null,
 role text not null check(role in ('user','assistant')),
 content text not null check(length(btrim(content)) between 1 and 4000),
 position bigint not null check(position>0),
 metadata jsonb not null default '{}'::jsonb check(jsonb_typeof(metadata)='object' and octet_length(metadata::text)<=1024),
 created_at timestamptz not null default now(),
 unique(conversation_id,client_message_id), unique(conversation_id,position)
);
create index akio_conversations_owner_list on public.akio_conversations(owner_id,archived,updated_at desc,id);
alter table public.akio_conversations enable row level security;
alter table public.akio_messages enable row level security;
-- Intentional deny-all RLS for browser roles. Every operation goes through the authenticated API.
revoke all on public.akio_conversations,public.akio_messages from public,anon,authenticated;
grant select,insert,update on public.akio_conversations to service_role;
grant select,insert on public.akio_messages to service_role;
create function public.akio_touch_conversation() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=clock_timestamp();return new;end;
$$;
create trigger akio_conversation_updated before update on public.akio_conversations for each row execute function public.akio_touch_conversation();
create function public.akio_append_user_message(p_owner uuid,p_conversation uuid,p_request uuid,p_content text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.akio_conversations; m public.akio_messages;
begin
 if p_owner is null or p_conversation is null or p_request is null or p_content is null or length(btrim(p_content)) not between 1 and 4000 then raise exception 'AKIO_INVALID_MESSAGE';end if;
 select * into c from public.akio_conversations where id=p_conversation and owner_id=p_owner for update;
 if not found then raise exception 'AKIO_NOT_FOUND';end if;
 -- Check retries before archived status: a retry never adds another message.
 select * into m from public.akio_messages where conversation_id=c.id and client_message_id=p_request;
 if found then
  if m.role<>'user' or m.content<>btrim(p_content) then raise exception 'AKIO_REQUEST_CONFLICT';end if;
  return jsonb_build_object('message',to_jsonb(m),'inserted',false);
 end if;
 if c.archived then raise exception 'AKIO_ARCHIVED';end if;
 update public.akio_conversations set next_message_order=next_message_order+1 where id=c.id returning * into c;
 insert into public.akio_messages(conversation_id,client_message_id,role,content,position,metadata)
 values(c.id,p_request,'user',btrim(p_content),c.next_message_order,'{"input_source":"text"}') returning * into m;
 return jsonb_build_object('message',to_jsonb(m),'inserted',true);
end;
$$;
revoke all on function public.akio_append_user_message(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.akio_append_user_message(uuid,uuid,uuid,text) to service_role;
revoke all on function public.akio_touch_conversation() from public,anon,authenticated;
commit;
