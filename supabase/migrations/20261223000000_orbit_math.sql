-- Matematik: konu (deste) = vocab_decks(subject='math', unit_no=Kapitel, section_no=konu), sorular study_items
alter table orbit.vocab_decks add column if not exists subject text not null default 'fr';
alter table orbit.vocab_decks add column if not exists section_no smallint;
alter table orbit.vocab_sessions add column if not exists subject text not null default 'fr';
create index if not exists vocab_answers_item_idx on orbit.vocab_answers (item_id, child_id, at desc) where item_id is not null;
create index if not exists vocab_decks_subject_idx on orbit.vocab_decks (family_id, subject, unit_no, section_no) where deleted_at is null;

alter table orbit.study_items drop constraint if exists study_items_type_check;
alter table orbit.study_items add constraint study_items_type_check
  check (type in ('conj', 'adjtable', 'adjagree', 'order', 'reading', 'writing', 'num', 'term', 'mc', 'multi', 'error', 'open'));

-- Desteler: ders bazında; boşsa matematikte tüm konular
create or replace function orbit.test_decks(p_child uuid, p_test orbit.study_tests)
 returns uuid[] language sql stable security definer set search_path to ''
as $function$
  select case when cardinality(coalesce(p_test.deck_ids, '{}')) > 0 then p_test.deck_ids
    when coalesce(p_test.subject, 'fr') <> 'fr' then coalesce(
      (select array_agg(d.id) from orbit.vocab_decks d where d.family_id = p_test.family_id and d.deleted_at is null and d.subject = p_test.subject), '{}')
    else coalesce(
      (select array_agg(distinct k.deck_id) from orbit.vocab_progress p
         join orbit.vocab_cards k on k.id = p.card_id
         join orbit.vocab_decks d on d.id = k.deck_id
        where p.child_id = p_child and k.deleted_at is null and d.deleted_at is null and k.family_id = p_test.family_id and d.book is not null and d.subject = 'fr'),
      (select array_agg(d.id) from orbit.vocab_decks d where d.family_id = p_test.family_id and d.deleted_at is null and d.book is not null and d.subject = 'fr' and d.unit_no <= 1),
      '{}') end
$function$;

-- Bölümler: type 'any' (+ types filtresi), all=true → konudaki tüm sorular
create or replace function orbit.school_pick(p_child uuid, p_test orbit.study_tests)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare sec jsonb; si int := 0; n int; pts numeric; items jsonb := '[]'::jsonb; i int := 0; x record; decks uuid[] := orbit.test_decks(p_child, p_test);
  words jsonb; w jsonb; v_all boolean; picked jsonb; cnt int; v_types text[];
begin
  for sec in select * from jsonb_array_elements(coalesce(p_test.sections, '[]'::jsonb)) loop
    v_all := coalesce((sec->>'all')::boolean, false);
    n := greatest(coalesce((sec->>'count')::int, 0), 0);
    pts := greatest(coalesce((sec->>'points')::numeric, n), 0);
    if n = 0 and not v_all then si := si + 1; continue; end if;
    v_types := case when jsonb_typeof(sec->'types') = 'array' then array(select jsonb_array_elements_text(sec->'types')) else '{}'::text[] end;
    if sec->>'type' = 'words' then
      words := orbit.test_words2(p_child, p_test, n);
      for w in select * from jsonb_array_elements(words) loop
        items := items || jsonb_build_object('i', i, 'sec', si, 'method', 'write', 'card', w->'card', 'cat', w->'cat', 'dir', 'de_fr', 'points', round(pts / n, 2));
        i := i + 1;
      end loop;
    elsif sec->>'type' = 'translate' then
      for x in select s.id from orbit.vocab_sentences s where s.deck_id = any (decks) and s.deleted_at is null order by random() limit n loop
        items := items || jsonb_build_object('i', i, 'sec', si, 'method', 'sentence', 'sentence', x.id, 'dir', 'de_fr', 'points', round(pts / n, 2));
        i := i + 1;
      end loop;
    else
      select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'type', z.type, 'data', z.data)), '[]'::jsonb) into picked from (
        select it.id, it.type, it.data from orbit.study_items it
         where it.deck_id = any (decks) and it.deleted_at is null
           and (it.type = sec->>'type'
                or (sec->>'type' = 'any' and (cardinality(v_types) = 0 or it.type = any (v_types))))
         order by random()
         limit case when v_all then null else n end) z;
      cnt := greatest(jsonb_array_length(picked), 1);
      if v_all and coalesce((sec->>'points')::numeric, 0) = 0 then pts := jsonb_array_length(picked); end if;
      for x in select value v from jsonb_array_elements(picked) loop
        items := items || jsonb_build_object('i', i, 'sec', si, 'method', x.v->>'type', 'item', x.v->>'id', 'data', x.v->'data',
                                             'points', round(pts / case when v_all then cnt else n end, 2));
        i := i + 1;
      end loop;
    end if;
    si := si + 1;
  end loop;
  return items;
end $function$;

create or replace function pg_temp.rep(src text, old text, new text) returns text language plpgsql as $f$
begin
  if position(old in src) = 0 then raise exception 'patch target not found: %', left(old, 80); end if;
  return replace(src, old, new);
end $f$;

-- Test başlat: matematikte alıştırma da school_pick ile; ders ve cevap şekli gönderilir
do $$
declare src text;
begin
  src := pg_get_functiondef('orbit.device_test_start'::regproc);
  src := pg_temp.rep(src, 'case when st.kind = ''practice'' then orbit.test_pick(dev.child_id, st) else orbit.school_pick(dev.child_id, st) end',
                      'case when st.kind = ''practice'' and coalesce(st.subject, ''fr'') = ''fr'' then orbit.test_pick(dev.child_id, st) else orbit.school_pick(dev.child_id, st) end');
  src := pg_temp.rep(src, '''started_at'', tr.started_at, ''pass_grade'', st.pass_grade);',
                      '''started_at'', tr.started_at, ''pass_grade'', st.pass_grade, ''subject'', coalesce(st.subject, ''fr''), ''answer_mode'', coalesce(st.mix->>''answer_mode'', ''mixed''));');
  execute src;

  src := pg_get_functiondef('orbit.device_test_finish'::regproc);
  src := pg_temp.rep(src, 'if it->>''method'' = ''writing'' then review := true; end if;',
                      'if it->>''method'' in (''writing'', ''open'') then review := true; end if;');
  src := pg_temp.rep(src, 'insert into orbit.vocab_sessions (child_id, family_id, day, started_at, seconds, cards, known, unknown, method, direction, wrong_cards, source, test_run_id, deck_ids)',
                      'insert into orbit.vocab_sessions (child_id, family_id, day, started_at, seconds, cards, known, unknown, method, direction, wrong_cards, source, test_run_id, deck_ids, subject)');
  src := pg_temp.rep(src, 'st.direction, res->''wrong'', case when r.id is null then ''test'' else ''task'' end, tr.id, st.deck_ids);',
                      'st.direction, res->''wrong'', case when r.id is null then ''test'' else ''task'' end, tr.id, st.deck_ids, coalesce(st.subject, ''fr''));');
  execute src;

  src := pg_get_functiondef('orbit.parent_review_test'::regproc);
  src := pg_temp.rep(src, 'where value->>''method'' = ''writing'' loop', 'where value->>''method'' in (''writing'', ''open'') loop');
  execute src;

  src := pg_get_functiondef('orbit.device_study_session'::regproc);
  src := pg_temp.rep(src, 'insert into orbit.vocab_sessions (child_id, family_id, day, started_at, seconds, cards, known, unknown, method, direction, wrong_cards, source, deck_ids)',
                      'insert into orbit.vocab_sessions (child_id, family_id, day, started_at, seconds, cards, known, unknown, method, direction, wrong_cards, source, deck_ids, subject)');
  src := pg_temp.rep(src, 'res->''wrong'', src, p_deck_ids)', 'res->''wrong'', src, p_deck_ids, case when p_method like ''math%'' then ''math'' else ''fr'' end)');
  src := pg_temp.rep(src, 'where s.child_id = dev.child_id and s.method = p_method and s.source = src', 'where s.child_id = dev.child_id and s.method = p_method and s.source = src and s.subject = case when p_method like ''math%'' then ''math'' else ''fr'' end');
  execute src;

  src := pg_get_functiondef('orbit.device_vocab'::regproc);
  src := pg_temp.rep(src, 'from orbit.vocab_sessions where child_id = ch.id and day = d)', 'from orbit.vocab_sessions where child_id = ch.id and day = d and subject = ''fr'')');
  src := pg_temp.rep(src, 'from orbit.vocab_sessions s where s.child_id = ch.id order by s.ended_at desc limit 40', 'from orbit.vocab_sessions s where s.child_id = ch.id and s.subject = ''fr'' order by s.ended_at desc limit 40');
  src := pg_temp.rep(src, 'from orbit.vocab_decks d2 where d2.family_id = ch.family_id and d2.deleted_at is null)', 'from orbit.vocab_decks d2 where d2.family_id = ch.family_id and d2.deleted_at is null and d2.subject = ''fr'')');
  execute src;
end $$;

create or replace function orbit.vocab_done_today(p_child uuid)
 returns integer language sql stable security definer set search_path to ''
as $function$
  select coalesce(sum(cards), 0)::int from orbit.vocab_sessions where child_id = p_child and day = orbit.vocab_today(p_child) and subject = 'fr'
$function$;

-- Görev kartı: ders bilgisi
do $$
declare src text;
begin
  src := pg_get_functiondef('orbit.task_test_info'::regproc);
  src := pg_temp.rep(src, '''kind'', coalesce(st.kind, ''practice''),', '''kind'', coalesce(st.kind, ''practice''), ''subject'', coalesce(st.subject, ''fr''),');
  src := pg_temp.rep(src, 'then (select coalesce(sum(greatest((value#>>''{}'')::int, 0)), 0) from jsonb_each(st.methods))',
                      'and coalesce(st.subject, ''fr'') = ''fr'' then (select coalesce(sum(greatest((value#>>''{}'')::int, 0)), 0) from jsonb_each(st.methods))');
  execute src;
end $$;

-- Telefon: matematik konuları, soruları ve çocuğun son cevapları (kendi çalışması için)
create or replace function orbit.device_study_items(p_subject text default 'math')
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare dev orbit.devices := orbit.current_device();
begin
  if dev.id is null or dev.kind <> 'child_phone' then raise exception 'not_allowed'; end if;
  return jsonb_build_object('decks', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', d.id, 'name', d.name, 'book', d.book, 'unit', d.unit_no, 'section', d.section_no,
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('id', it.id, 'type', it.type, 'data', it.data,
                 'last', (select a.correct from orbit.vocab_answers a where a.item_id = it.id and a.child_id = dev.child_id order by a.at desc limit 1))
               order by it.sort, it.created_at)
          from orbit.study_items it where it.deck_id = d.id and it.deleted_at is null), '[]'::jsonb)
    ) order by d.unit_no nulls last, d.section_no nulls last, d.name)
    from orbit.vocab_decks d where d.family_id = dev.family_id and d.subject = p_subject and d.deleted_at is null), '[]'::jsonb));
end $function$;
grant execute on function orbit.device_study_items(text) to anon, authenticated;
