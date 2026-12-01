-- Orbit profilleri: adı olan "açık Orbit ekranları" listeleri; bölüm / kullanım profili / tam kilit için seçilir (çocuğa göre farklı olabilir)
create table if not exists orbit.orbit_profiles (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references orbit.families(id) on delete cascade,
  name text not null,
  icon text,
  screens text[] not null default '{}',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
alter table orbit.orbit_profiles enable row level security;
create policy parent_all on orbit.orbit_profiles for all to authenticated using (family_id = orbit.parent_family()) with check (family_id = orbit.parent_family());
create policy device_read on orbit.orbit_profiles for select to authenticated using (family_id = orbit.device_family());
grant select, insert, update, delete on orbit.orbit_profiles to authenticated;
create trigger rt_notify after insert or update or delete on orbit.orbit_profiles for each row execute function orbit.rt_notify();

-- Bölüm: Orbit profili + çocuğa göre farklı kullanım / Orbit profili ({child_id: id})
alter table orbit.profile_sections
  add column if not exists orbit_profile_id uuid references orbit.orbit_profiles(id) on delete set null,
  add column if not exists mode_by_child jsonb not null default '{}',
  add column if not exists orbit_by_child jsonb not null default '{}';

-- Kullanım profili: grup / uygulama kuralları ({"*"|"grp:<id>"|paket: {rule: open|timed|blocked, max: dk|null}}) + Orbit profili
alter table orbit.modes
  add column if not exists app_rules jsonb not null default '{}',
  add column if not exists orbit_profile_id uuid references orbit.orbit_profiles(id) on delete set null,
  add column if not exists orbit_by_child jsonb not null default '{}';

-- Bölüm türü: kurallı profillerde "Diğer uygulamalar" kuralı belirler
create or replace function orbit.mode_kind(m orbit.modes) returns text language sql immutable set search_path to '' as $$
  select case
    when m.kiosk_enabled then 'kiosk'
    when m.app_rules ? '*' and (m.app_rules -> '*' ->> 'rule') in ('open','timed','blocked') then m.app_rules -> '*' ->> 'rule'
    when m.others_blocked then 'blocked'
    when m.counts_toward_daily then 'timed'
    else 'open' end
$$;

-- Hazır Orbit profilleri + bugünkü tam kilit ekranları profile dönüşür (davranış aynı kalır)
do $$
declare f record; all_s text[] := array['tasks','plan','videos','agenda','grades','vocab','messages','music','timer','alarms','wallet','ask','vault','wifi','profile','about'];
  tk uuid; scr text[];
begin
  for f in select id from orbit.families loop
    if exists (select 1 from orbit.orbit_profiles where family_id = f.id) then continue; end if;
    insert into orbit.orbit_profiles (family_id, name, icon, screens, sort_order) values
      (f.id, 'Hepsi', '☀️', all_s, 0),
      (f.id, 'Ders', '📚', array['tasks','plan','agenda','grades','vocab','messages','timer','alarms'], 1),
      (f.id, 'Gece', '🌙', array['alarms','timer','ask','music'], 2),
      (f.id, 'Komple kapalı', '🚫', '{}', 4);
    select m.kiosk_screens into scr from orbit.modes m where m.family_id = f.id and m.builtin = 'kiosk' and coalesce(array_length(m.kiosk_screens,1),0) > 0 limit 1;
    if scr is null then select array(select jsonb_array_elements_text(c.kiosk_settings -> 'screens')) into scr from orbit.children c where c.family_id = f.id and c.kiosk_settings ? 'screens' limit 1; end if;
    insert into orbit.orbit_profiles (family_id, name, icon, screens, sort_order) values (f.id, 'Tam kilit', '🔒', coalesce(scr, array['tasks','messages','music','timer','alarms']), 3) returning id into tk;
    update orbit.modes set orbit_profile_id = tk where family_id = f.id and kiosk_enabled and coalesce(array_length(kiosk_screens,1),0) > 0;
    update orbit.children set kiosk_settings = coalesce(kiosk_settings, '{}') || jsonb_build_object('orbit_profile_id', tk) where family_id = f.id;
  end loop;
end $$;
