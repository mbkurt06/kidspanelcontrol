-- Hatalı soru bildirimleri: çocuk telefondan bir soruyu/kartı bildirir, panelde listelenir
create table if not exists orbit.item_reports (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references orbit.families(id) on delete cascade,
  child_id uuid references orbit.children(id) on delete set null,
  item_kind text not null default 'study' check (item_kind in ('study', 'card', 'sent')),
  item_id uuid not null,
  deck_id uuid,
  subject text not null default 'fr',
  reason text not null default 'other',
  note text,
  label text,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index if not exists item_reports_open_uq on orbit.item_reports (child_id, item_id) where status = 'open';
create index if not exists item_reports_family_idx on orbit.item_reports (family_id, subject, status, created_at desc);

alter table orbit.item_reports enable row level security;
drop policy if exists parent_all on orbit.item_reports;
create policy parent_all on orbit.item_reports for all to authenticated
  using (family_id = orbit.parent_family()) with check (family_id = orbit.parent_family());
grant select, insert, update, delete on orbit.item_reports to authenticated;

create or replace function orbit.device_report_item(p_item uuid, p_kind text, p_reason text, p_note text default null, p_label text default null)
 returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
  dev orbit.devices := orbit.current_device();
  v_deck uuid; v_subject text; v_id uuid;
begin
  if dev.id is null or dev.kind <> 'child_phone' then raise exception 'not_allowed'; end if;
  if p_kind = 'card' then
    select k.deck_id, coalesce(d.subject, 'fr') into v_deck, v_subject
      from orbit.vocab_cards k join orbit.vocab_decks d on d.id = k.deck_id
     where k.id = p_item and k.family_id = dev.family_id;
  elsif p_kind = 'sent' then
    select k.deck_id, coalesce(d.subject, 'fr') into v_deck, v_subject
      from orbit.vocab_sentences k join orbit.vocab_decks d on d.id = k.deck_id
     where k.id = p_item and k.family_id = dev.family_id;
  else
    select it.deck_id, coalesce(d.subject, 'fr') into v_deck, v_subject
      from orbit.study_items it join orbit.vocab_decks d on d.id = it.deck_id
     where it.id = p_item and d.family_id = dev.family_id;
  end if;
  if v_deck is null then raise exception 'not_found'; end if;

  update orbit.item_reports set reason = coalesce(nullif(trim(p_reason), ''), 'other'),
         note = nullif(trim(coalesce(p_note, '')), ''), label = coalesce(nullif(trim(coalesce(p_label, '')), ''), label), updated_at = now()
   where child_id = dev.child_id and item_id = p_item and status = 'open'
  returning id into v_id;
  if v_id is null then
    insert into orbit.item_reports (family_id, child_id, item_kind, item_id, deck_id, subject, reason, note, label)
    values (dev.family_id, dev.child_id, case when p_kind in ('card', 'sent') then p_kind else 'study' end, p_item, v_deck, v_subject,
            coalesce(nullif(trim(p_reason), ''), 'other'), nullif(trim(coalesce(p_note, '')), ''), nullif(trim(coalesce(p_label, '')), ''))
    returning id into v_id;
  end if;
  return v_id;
end $function$;
grant execute on function orbit.device_report_item(uuid, text, text, text, text) to anon, authenticated;
