-- Preserve original Firestore document IDs and Firebase UIDs. Only server-side
-- calls are allowed. A revision per collection protects reads including phantoms.
create table public.academy_documents (
  collection text not null check (collection in (
    'users','userProgress','xpTransactions','learningPaths','courses','lessons',
    'adminAuditLogs','quizzes','questions','quizAttempts','quizSummaries','simulations',
    'simulationAttempts','badges','userBadges','certificates','aiConversations','aiMessages'
  )),
  id text not null check (length(id) between 1 and 1500 and strpos(id,'/')=0),
  body jsonb not null check(jsonb_typeof(body)='object'),
  primary key (collection,id)
);
create index academy_fields on public.academy_documents using gin(body jsonb_path_ops);
create table public.academy_revisions (collection text primary key, revision bigint not null default 0);
alter table public.academy_documents enable row level security;
alter table public.academy_revisions enable row level security;
revoke all on public.academy_documents, public.academy_revisions from public,anon,authenticated;
grant select,insert,update,delete on public.academy_documents,public.academy_revisions to service_role;

create function public.academy_read(queries jsonb) returns jsonb
language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'revision',coalesce((select revision from public.academy_revisions where collection=q->>'collection'),0),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'body',d.body))
       from public.academy_documents d where d.collection=q->>'collection'
       and (not (q ? 'id') or d.id=q->>'id')
       and d.body @> coalesce(q->'equals','{}'::jsonb)), '[]'::jsonb)
  ) order by n),'[]'::jsonb)
  from jsonb_array_elements(queries) with ordinality t(q,n);
$$;
create function public.academy_commit(writes jsonb, expected jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare c text; op jsonb; rev bigint;
begin
  -- Lock in a stable order. The whole batch rolls back on any conflict.
  for c in select distinct name from (
      select jsonb_object_keys(expected) name union all
      select value->>'collection' from jsonb_array_elements(writes)
    ) s order by name loop
    insert into public.academy_revisions (collection) values(c) on conflict do nothing;
    select revision into rev from public.academy_revisions where collection=c for update;
    if expected ? c and rev <> (expected->>c)::bigint then
      raise exception 'stale read' using errcode='40001';
    end if;
  end loop;
  for op in select value from jsonb_array_elements(writes) loop
    c:=op->>'collection';
    case op->>'type'
      when 'delete' then delete from public.academy_documents where collection=c and id=op->>'id';
      when 'update' then
        update public.academy_documents set body=body||(op->'body') where collection=c and id=op->>'id';
        if not found then raise exception 'missing document'; end if;
      when 'create' then insert into public.academy_documents values(c,op->>'id',op->'body');
      when 'set','merge' then
        insert into public.academy_documents as d values(c,op->>'id',op->'body')
        on conflict(collection,id) do update set body=case when op->>'type'='merge'
            then d.body||excluded.body else excluded.body end;
      else raise exception 'unknown write';
    end case;
  end loop;
  update public.academy_revisions set revision=revision+1 where collection in
    (select value->>'collection' from jsonb_array_elements(writes));
  return jsonb_build_object('count',jsonb_array_length(writes));
end;
$$;
revoke execute on function public.academy_read(jsonb),public.academy_commit(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.academy_read(jsonb),public.academy_commit(jsonb,jsonb) to service_role;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values('avatars','avatars',false,2097152,array['image/png','image/jpeg','image/webp']);
