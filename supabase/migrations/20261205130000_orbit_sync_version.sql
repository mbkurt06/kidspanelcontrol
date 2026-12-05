-- Trafik azaltma: telefon her 30 sn'de ~45 tabloyu baştan okuyordu (günde ~230 bin istek, Supabase egress kotası aşıldı).
-- Artık her çocuk için bir "eşitleme sürümü" tutulur. İlgili tablolardan biri değişince (rt_notify zaten çalışıyor) sürüm artar.
-- Telefon sadece bu küçük sayıyı sorar; tüm kuralları yalnızca sayı değiştiyse (ya da canlı bağlantı haber verirse) indirir.

create table if not exists orbit.sync_versions (
  child_id uuid primary key,
  v bigint not null default 1,
  changed_at timestamptz not null default now()
);
alter table orbit.sync_versions enable row level security;
-- Politika yok: sadece aşağıdaki güvenli fonksiyonlar okur/yazar

create or replace function orbit.sync_bump(p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare c uuid; k text;
begin
  foreach c in array coalesce(p_ids, '{}') loop
    k := 'orbit.sv_' || replace(c::text, '-', '');
    if coalesce(current_setting(k, true), '') = '1' then continue; end if;  -- aynı işlemde bir kez
    perform set_config(k, '1', true);
    insert into orbit.sync_versions (child_id, v, changed_at) values (c, 1, now())
      on conflict (child_id) do update set v = orbit.sync_versions.v + 1, changed_at = now();
  end loop;
end $$;
revoke all on function orbit.sync_bump(uuid[]) from public, anon, authenticated;

create or replace function orbit.device_sync_version() returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.v from orbit.sync_versions s where s.child_id = (orbit.current_device()).child_id), 0);
$$;
revoke all on function orbit.device_sync_version() from public, anon;
grant execute on function orbit.device_sync_version() to authenticated;

create or replace function orbit.rt_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := to_jsonb(coalesce(new, old));
  cid uuid := nullif(r ->> 'child_id', '')::uuid;
  fid uuid := nullif(r ->> 'family_id', '')::uuid;
  ids uuid[];
  c uuid;
  k text;
  body jsonb;
begin
  if tg_table_name = 'children' then cid := (r ->> 'id')::uuid; end if;
  if cid is not null then
    ids := array[cid];
  elsif fid is not null then
    select array_agg(id) into ids from orbit.children where family_id = fid;
  else
    select array_agg(id) into ids from orbit.children;
  end if;
  perform orbit.sync_bump(ids);
  body := jsonb_build_object('table', tg_table_name);
  if tg_table_name = 'commands' and tg_op = 'INSERT' then body := body || jsonb_build_object('record', r); end if;
  foreach c in array coalesce(ids, '{}') loop
    k := 'orbit.rt_' || replace(c::text, '-', '') || '_' || tg_table_name;
    if tg_table_name <> 'commands' and coalesce(current_setting(k, true), '') = '1' then continue; end if;
    perform set_config(k, '1', true);
    begin
      perform realtime.send(body, 'changed', 'orbit-' || c::text, false);
    exception when others then null;
    end;
  end loop;
  return null;
end $$;

create or replace function orbit.rt_notify_chat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c uuid; ids uuid[];
begin
  ids := coalesce(case when tg_op = 'DELETE' then old.child_ids else new.child_ids end, '{}');
  perform orbit.sync_bump(ids);
  foreach c in array ids loop
    begin perform realtime.send(jsonb_build_object('table', 'chats'), 'changed', 'orbit-' || c::text, false); exception when others then null; end;
  end loop;
  return null;
end $$;

create or replace function orbit.rt_notify_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c uuid; ids uuid[];
begin
  select child_ids into ids from orbit.chats where id = (case when tg_op = 'DELETE' then old.chat_id else new.chat_id end);
  perform orbit.sync_bump(ids);
  foreach c in array coalesce(ids, '{}') loop
    begin perform realtime.send(jsonb_build_object('table', 'messages'), 'changed', 'orbit-' || c::text, false); exception when others then null; end;
  end loop;
  return null;
end $$;

-- Telefonun okuduğu ama haber vermeyen tablolar (video ilerlemesini telefon kendisi yazar, eklenmez)
do $$
declare t text;
begin
  foreach t in array array['families', 'app_usage_rules', 'task_groups'] loop
    if to_regclass('orbit.' || t) is not null then
      execute format('drop trigger if exists rt_notify on orbit.%I', t);
      execute format('create trigger rt_notify after insert or update or delete on orbit.%I for each row execute function orbit.rt_notify()', t);
    end if;
  end loop;
end $$;

-- Başlangıç: her çocuğa bir sürüm
insert into orbit.sync_versions (child_id) select id from orbit.children on conflict do nothing;
