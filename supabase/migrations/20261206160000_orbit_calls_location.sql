-- Aramalar (izinli kişiler, gelen/giden kuralları, arama geçmişi) ve konum (5 dk, şimdi bul, canlı izle, yerler)

-- Çocuğun family_id'sini satıra yazar (telefon sadece child_id gönderir)
create or replace function orbit.fill_family_from_child() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.family_id is null then select family_id into new.family_id from orbit.children where id = new.child_id; end if;
  return new;
end $$;

-- ── Aramalar ──
alter table orbit.children add column if not exists call_settings jsonb not null default '{"out":"all","in":"all"}';

create table if not exists orbit.call_contacts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references orbit.families(id) on delete cascade,
  child_id uuid not null references orbit.children(id) on delete cascade,
  name text not null,
  number text not null,
  call_out boolean not null default true,
  call_in boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists call_contacts_child on orbit.call_contacts (child_id);

create table if not exists orbit.call_log (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references orbit.families(id) on delete cascade,
  child_id uuid not null references orbit.children(id) on delete cascade,
  at timestamptz not null,
  direction text not null check (direction in ('in', 'out')),
  number text,
  name text,
  duration_sec int,
  status text not null check (status in ('ok', 'blocked', 'missed', 'rejected')),
  created_at timestamptz not null default now(),
  unique (child_id, at, direction, number)
);
create index if not exists call_log_child_at on orbit.call_log (child_id, at desc);

-- ── Konum ──
create table if not exists orbit.child_locations (
  id bigint generated always as identity primary key,
  family_id uuid references orbit.families(id) on delete cascade,
  child_id uuid not null references orbit.children(id) on delete cascade,
  at timestamptz not null,
  lat double precision not null,
  lng double precision not null,
  accuracy real,
  battery int,
  source text not null default 'auto' check (source in ('auto', 'now', 'live')),
  created_at timestamptz not null default now()
);
create index if not exists child_locations_child_at on orbit.child_locations (child_id, at desc);

create table if not exists orbit.places (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references orbit.families(id) on delete cascade,
  name text not null,
  icon text,
  lat double precision not null,
  lng double precision not null,
  radius_m int not null default 150,
  notify_arrive boolean not null default true,
  notify_leave boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists orbit.place_presence (
  child_id uuid not null references orbit.children(id) on delete cascade,
  place_id uuid not null references orbit.places(id) on delete cascade,
  inside boolean not null,
  since timestamptz not null default now(),
  primary key (child_id, place_id)
);

-- RLS: ebeveyn ailesinin her şeyi; telefon kendi satırlarını yazar / okur
alter table orbit.call_contacts enable row level security;
alter table orbit.call_log enable row level security;
alter table orbit.child_locations enable row level security;
alter table orbit.places enable row level security;
alter table orbit.place_presence enable row level security;

create policy parent_all on orbit.call_contacts for all to authenticated using (family_id = orbit.parent_family()) with check (family_id = orbit.parent_family());
create policy device_read on orbit.call_contacts for select to authenticated using (child_id = orbit.device_child());
create policy parent_all on orbit.call_log for all to authenticated using (family_id = orbit.parent_family()) with check (family_id = orbit.parent_family());
create policy device_insert on orbit.call_log for insert to authenticated with check (child_id = orbit.device_child());
create policy parent_all on orbit.child_locations for all to authenticated using (family_id = orbit.parent_family()) with check (family_id = orbit.parent_family());
create policy device_insert on orbit.child_locations for insert to authenticated with check (child_id = orbit.device_child());
create policy parent_all on orbit.places for all to authenticated using (family_id = orbit.parent_family()) with check (family_id = orbit.parent_family());
create policy parent_read on orbit.place_presence for select to authenticated using (child_id in (select id from orbit.children where family_id = orbit.parent_family()));

grant select, insert, update, delete on orbit.call_contacts, orbit.call_log, orbit.child_locations, orbit.places to authenticated;
grant select on orbit.place_presence to authenticated;

create trigger fill_family before insert on orbit.call_contacts for each row execute function orbit.fill_family_from_child();
create trigger fill_family before insert on orbit.call_log for each row execute function orbit.fill_family_from_child();
create trigger fill_family before insert on orbit.child_locations for each row execute function orbit.fill_family_from_child();

-- Telefon izinli kişiler değişince yeniden eşitlesin
create trigger rt_notify after insert or update or delete on orbit.call_contacts for each row execute function orbit.rt_notify();

-- Yer bildirimleri: konum gelince yerlere giriş / çıkış (gidip gelme olmasın diye çıkışta pay bırakılır)
create or replace function orbit.on_child_location() returns trigger language plpgsql security definer set search_path to '' as $$
declare p record; d double precision; was boolean; now_in boolean;
begin
  -- 30 günden eski konumlar ve 60 günden eski arama kayıtları silinir (ara sıra)
  if random() < 0.02 then
    delete from orbit.child_locations where at < now() - interval '30 days';
    delete from orbit.call_log where at < now() - interval '60 days';
  end if;
  if coalesce(new.accuracy, 0) > 300 then return null; end if;
  for p in select * from orbit.places where family_id = new.family_id loop
    d := 6371000 * 2 * asin(sqrt(power(sin(radians(new.lat - p.lat) / 2), 2) + cos(radians(p.lat)) * cos(radians(new.lat)) * power(sin(radians(new.lng - p.lng) / 2), 2)));
    select inside into was from orbit.place_presence where child_id = new.child_id and place_id = p.id;
    if was is null then
      insert into orbit.place_presence (child_id, place_id, inside, since) values (new.child_id, p.id, d <= p.radius_m, new.at);
      continue;
    end if;
    now_in := case when was then d <= p.radius_m * 1.3 + least(coalesce(new.accuracy, 0), 100) else d <= p.radius_m end;
    if now_in is distinct from was then
      update orbit.place_presence set inside = now_in, since = new.at where child_id = new.child_id and place_id = p.id;
      if (now_in and p.notify_arrive) or (not now_in and p.notify_leave) then
        insert into orbit.events (family_id, child_id, type, payload)
        values (new.family_id, new.child_id, 'place_alert', jsonb_build_object('action', case when now_in then 'arrive' else 'leave' end, 'place', p.name, 'icon', p.icon, 'place_id', p.id, 'at', new.at));
      end if;
    end if;
  end loop;
  return null;
end $$;
create trigger on_child_location after insert on orbit.child_locations for each row execute function orbit.on_child_location();

-- Bildirim gönderilen olaylara yer ve engellenen arama eklenir
create or replace function orbit.on_event_push() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.type in ('task_submitted', 'time_request', 'app_request', 'app_installed', 'parent_device_pending',
                  'device_owner_lost', 'offline_long', 'device_paired', 'push_test', 'message', 'timer_alert', 'recording_alert',
                  'pin_unlock', 'pin_fail', 'wifi_alert', 'place_alert', 'call_blocked') then
    perform orbit.call_function('orbit-push', jsonb_build_object('event_id', new.id));
  end if;
  return new;
end;
$$;
