-- Alanlar: daire ya da çizilen çokgen; konum bildirim kuralları (çocuklar, alanlar, varınca / ayrılınca / yaklaşınca, gün-saat);
-- telefon yeniden çevrim içi olunca bildirim

alter table orbit.places
  add column if not exists kind text not null default 'circle' check (kind in ('circle', 'polygon')),
  add column if not exists polygon jsonb;

create table if not exists orbit.location_rules (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references orbit.families(id) on delete cascade,
  name text not null,
  enabled boolean not null default true,
  child_ids uuid[],               -- null = bütün çocuklar
  place_ids uuid[] not null default '{}',
  trigger text not null check (trigger in ('arrive', 'leave', 'near')),
  near_m int not null default 500,
  days int[],                     -- 1 = pazartesi … 7 = pazar; null = her gün
  start_time time,
  end_time time,
  message text,
  created_at timestamptz not null default now()
);
create table if not exists orbit.location_rule_state (
  rule_id uuid not null references orbit.location_rules(id) on delete cascade,
  child_id uuid not null references orbit.children(id) on delete cascade,
  place_id uuid not null references orbit.places(id) on delete cascade,
  state boolean not null,
  since timestamptz not null default now(),
  primary key (rule_id, child_id, place_id)
);
alter table orbit.location_rules enable row level security;
alter table orbit.location_rule_state enable row level security;
create policy parent_all on orbit.location_rules for all to authenticated using (family_id = orbit.parent_family()) with check (family_id = orbit.parent_family());
grant select, insert, update, delete on orbit.location_rules to authenticated;

-- Nokta çokgenin içinde mi (ışın yöntemi); polygon = [[lat,lng], …]
create or replace function orbit.point_in_poly(plat double precision, plng double precision, poly jsonb) returns boolean
language plpgsql immutable set search_path to '' as $$
declare n int := coalesce(jsonb_array_length(poly), 0); i int; j int; yi double precision; xi double precision; yj double precision; xj double precision; inside boolean := false;
begin
  if n < 3 then return false; end if;
  j := n - 1;
  for i in 0 .. n - 1 loop
    yi := (poly -> i ->> 0)::double precision; xi := (poly -> i ->> 1)::double precision;
    yj := (poly -> j ->> 0)::double precision; xj := (poly -> j ->> 1)::double precision;
    if ((yi > plat) <> (yj > plat)) and (plng < (xj - xi) * (plat - yi) / nullif(yj - yi, 0) + xi) then inside := not inside; end if;
    j := i;
  end loop;
  return inside;
end $$;

create or replace function orbit.geo_m(alat double precision, alng double precision, blat double precision, blng double precision) returns double precision
language sql immutable set search_path to '' as $$
  select 6371000 * 2 * asin(sqrt(power(sin(radians(blat - alat) / 2), 2) + cos(radians(alat)) * cos(radians(blat)) * power(sin(radians(blng - alng) / 2), 2)))
$$;

-- Noktanın alana uzaklığı (içindeyse 0; çokgende köşelere en yakın mesafe yaklaşık)
create or replace function orbit.place_dist(p orbit.places, plat double precision, plng double precision) returns double precision
language plpgsql stable set search_path to '' as $$
declare d double precision; i int;
begin
  if p.kind = 'polygon' and p.polygon is not null then
    if orbit.point_in_poly(plat, plng, p.polygon) then return 0; end if;
    d := null;
    for i in 0 .. jsonb_array_length(p.polygon) - 1 loop
      d := least(coalesce(d, 1e12), orbit.geo_m(plat, plng, (p.polygon -> i ->> 0)::double precision, (p.polygon -> i ->> 1)::double precision));
    end loop;
    return coalesce(d, 1e12);
  end if;
  return greatest(0, orbit.geo_m(plat, plng, p.lat, p.lng) - p.radius_m);
end $$;

create or replace function orbit.on_child_location() returns trigger language plpgsql security definer set search_path to '' as $$
declare r record; p orbit.places; d double precision; was boolean; now_on boolean; loc timestamp; acc double precision; kid text; msg text; pad double precision;
begin
  if random() < 0.02 then
    delete from orbit.child_locations where at < now() - interval '30 days';
    delete from orbit.call_log where at < now() - interval '60 days';
  end if;
  acc := coalesce(new.accuracy, 0);
  if acc > 200 then return null; end if;
  loc := new.at at time zone 'Europe/Berlin';
  select name into kid from orbit.children where id = new.child_id;
  for r in select * from orbit.location_rules where family_id = new.family_id and enabled
             and (child_ids is null or new.child_id = any(child_ids)) loop
    for p in select * from orbit.places where id = any(r.place_ids) loop
      d := orbit.place_dist(p, new.lat, new.lng);
      select state into was from orbit.location_rule_state where rule_id = r.id and child_id = new.child_id and place_id = p.id;
      -- Kenarda gidip gelmesin: durumdan çıkmak için konum doğruluğu kadar pay
      pad := least(acc, 100) + 20;
      if r.trigger = 'near' then
        now_on := case when was then d <= r.near_m + pad else d <= r.near_m end;
      else
        now_on := case when was then d <= pad else d = 0 end;
      end if;
      if was is null then
        insert into orbit.location_rule_state (rule_id, child_id, place_id, state, since) values (r.id, new.child_id, p.id, now_on, new.at);
        continue;
      end if;
      if now_on is not distinct from was then continue; end if;
      update orbit.location_rule_state set state = now_on, since = new.at where rule_id = r.id and child_id = new.child_id and place_id = p.id;
      -- Kural ne zaman bildirir: varınca (içeri girdi), ayrılınca (dışarı çıktı), yaklaşınca (yakına geldi)
      if (r.trigger in ('arrive', 'near') and not now_on) or (r.trigger = 'leave' and now_on) then continue; end if;
      if r.days is not null and not (extract(isodow from loc)::int = any(r.days)) then continue; end if;
      if r.start_time is not null and r.end_time is not null then
        if r.start_time <= r.end_time and not (loc::time between r.start_time and r.end_time) then continue; end if;
        if r.start_time > r.end_time and not (loc::time >= r.start_time or loc::time <= r.end_time) then continue; end if;
      end if;
      msg := coalesce(nullif(trim(r.message), ''), kid || ' ' || case r.trigger
        when 'arrive' then p.name || ' alanına vardı'
        when 'leave' then p.name || ' alanından ayrıldı'
        else p.name || ' alanına yaklaşıyor (' || r.near_m || ' m)' end);
      insert into orbit.events (family_id, child_id, type, payload)
      values (new.family_id, new.child_id, 'place_alert', jsonb_build_object('action', r.trigger, 'place', p.name, 'icon', p.icon, 'place_id', p.id, 'rule', r.name, 'rule_id', r.id, 'message', msg, 'at', new.at));
    end loop;
  end loop;
  return null;
end $$;

-- Telefon yeniden çevrim içi (15 dk'dan uzun sessizlikten sonra)
create or replace function orbit.on_device_seen() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.kind = 'child_phone' and old.last_seen_at is not null and new.last_seen_at is not null
     and new.last_seen_at - old.last_seen_at > interval '15 minutes' then
    insert into orbit.events (family_id, child_id, type, payload)
    values (new.family_id, new.child_id, 'online_back', jsonb_build_object('offline_minutes', round(extract(epoch from new.last_seen_at - old.last_seen_at) / 60), 'since', old.last_seen_at));
  end if;
  return null;
end $$;
drop trigger if exists on_device_seen on orbit.devices;
create trigger on_device_seen after update of last_seen_at on orbit.devices for each row execute function orbit.on_device_seen();

create or replace function orbit.on_event_push() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.type in ('task_submitted', 'time_request', 'app_request', 'app_installed', 'parent_device_pending',
                  'device_owner_lost', 'offline_long', 'device_paired', 'push_test', 'message', 'timer_alert', 'recording_alert',
                  'pin_unlock', 'pin_fail', 'wifi_alert', 'place_alert', 'call_blocked', 'online_back') then
    perform orbit.call_function('orbit-push', jsonb_build_object('event_id', new.id));
  end if;
  return new;
end;
$$;

-- Eski yer başına "varınca / çıkınca" bildirimi yerini kurallara bırakır
drop table if exists orbit.place_presence;
