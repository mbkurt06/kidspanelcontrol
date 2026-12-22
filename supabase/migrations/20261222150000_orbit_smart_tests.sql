-- Smart (Akıllı) word selection, per-group breakdown, learn / self-test sources

alter table orbit.test_runs add column if not exists breakdown jsonb;

-- one box step per day once a word is past box 2; a wrong answer drops 2 boxes (not to zero)
create or replace function orbit.vocab_mark(p_child uuid, p_family uuid, p_card uuid, p_ok boolean, p_day date)
returns void language plpgsql security definer set search_path = '' as $$
declare b int; la timestamptz;
begin
  select box, last_at into b, la from orbit.vocab_progress where child_id = p_child and card_id = p_card;
  b := case
         when not p_ok then greatest(1, coalesce(b, 0) - 2)
         when la is not null and (la at time zone 'Europe/Berlin')::date = p_day and coalesce(b, 0) >= 2 then b
         else least(coalesce(b, 0) + 1, 5) end;
  insert into orbit.vocab_progress (child_id, card_id, family_id, box, due_on, right_count, wrong_count, last_at)
  values (p_child, p_card, p_family, b, p_day + (array[1, 3, 7, 14, 30])[b], case when p_ok then 1 else 0 end, case when p_ok then 0 else 1 end, now())
  on conflict (child_id, card_id) do update
    set box = excluded.box, due_on = excluded.due_on, last_at = now(),
        right_count = vocab_progress.right_count + excluded.right_count,
        wrong_count = vocab_progress.wrong_count + excluded.wrong_count;
end $$;

-- word picking with categories: hard | due | learning | stale | known | new
create or replace function orbit.test_words2(p_child uuid, p_test orbit.study_tests, p_n int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare picked uuid[] := '{}'; res jsonb := '[]'::jsonb; used uuid[] := '{}'; today date := orbit.vocab_today(p_child);
  groups jsonb := '[]'::jsonb; g jsonb; want int; tot numeric; acc numeric; x record; guard int := 0;
  wh numeric; wd numeric; wl numeric; ws numeric; wn numeric; pref text[];
  m jsonb := coalesce(p_test.mix, '{}'::jsonb);
begin
  if coalesce(p_n, 0) <= 0 then return res; end if;
  if p_test.source = 'pick' then
    select coalesce(array_agg(v::uuid), '{}') into picked from jsonb_array_elements_text(coalesce(m->'cards', '[]'::jsonb)) v;
  end if;
  drop table if exists pg_temp._pool;
  create temp table _pool on commit drop as
    select k.id, coalesce(p.box, 0) box,
           case when p.card_id is null then 'new'
                when p.wrong_count > 0 and (p.box <= 2 or p.wrong_count >= p.right_count) then 'hard'
                when p.due_on is not null and p.due_on <= today then 'due'
                when p.box >= 4 and p.last_at < now() - interval '14 days' then 'stale'
                when p.box >= 4 then 'known'
                else 'learning' end cat,
           random() + case when exists (select 1 from orbit.vocab_answers a where a.child_id = p_child and a.card_id = k.id and a.at > now() - interval '20 hours') then 1 else 0 end r
      from orbit.vocab_cards k
      left join orbit.vocab_progress p on p.card_id = k.id and p.child_id = p_child
     where k.deleted_at is null and k.family_id = p_test.family_id
       and (case when p_test.source = 'pick' then k.id = any (picked) else k.deck_id = any (p_test.deck_ids) end);
  if not exists (select 1 from pg_temp._pool) then return res; end if;

  if p_test.source = 'smart' then
    wh := greatest(coalesce((m->>'hard')::numeric, 30), 0);
    wd := greatest(coalesce((m->>'due')::numeric, 25), 0);
    wl := greatest(coalesce((m->>'learning')::numeric, 15), 0);
    ws := greatest(coalesce((m->>'stale')::numeric, 10), 0);
    wn := greatest(coalesce((m->>'new')::numeric, 20), 0);
    if coalesce((m->>'adaptive')::boolean, true) then
      select case when count(*) >= 10 then avg(case when correct then 1.0 else 0.0 end) end into acc
        from orbit.vocab_answers where child_id = p_child and at > now() - interval '14 days';
      if acc >= 0.85 then wn := wn + 10; wh := wh + 5; wd := greatest(wd - 10, 0); wl := greatest(wl - 5, 0);
      elsif acc < 0.6 then wn := greatest(wn - 10, 0); wd := wd + 5; wl := wl + 5; end if;
    end if;
    tot := greatest(wh + wd + wl + ws + wn, 1);
    groups := jsonb_build_array(
      jsonb_build_object('cats', jsonb_build_array('hard'), 'n', round(p_n * wh / tot)),
      jsonb_build_object('cats', jsonb_build_array('due'), 'n', round(p_n * wd / tot)),
      jsonb_build_object('cats', jsonb_build_array('learning'), 'n', round(p_n * wl / tot)),
      jsonb_build_object('cats', jsonb_build_array('stale'), 'n', round(p_n * ws / tot)),
      jsonb_build_object('cats', jsonb_build_array('new'), 'n', round(p_n * wn / tot)));
    pref := array['hard', 'due', 'learning', 'stale', 'new', 'known'];
  else
    tot := coalesce((m->>'hard')::numeric, 0) + coalesce((m->>'new')::numeric, 0) + coalesce((m->>'easy')::numeric, 0) + coalesce((m->>'random')::numeric, 0);
    if tot > 0 and p_test.source <> 'pick' then
      groups := jsonb_build_array(
        jsonb_build_object('cats', jsonb_build_array('hard'), 'n', round(p_n * coalesce((m->>'hard')::numeric, 0) / tot)),
        jsonb_build_object('cats', jsonb_build_array('new'), 'n', round(p_n * coalesce((m->>'new')::numeric, 0) / tot)),
        jsonb_build_object('cats', jsonb_build_array('due', 'learning', 'stale', 'known'), 'n', round(p_n * coalesce((m->>'easy')::numeric, 0) / tot)),
        jsonb_build_object('cats', jsonb_build_array('hard', 'due', 'learning', 'stale', 'known', 'new'), 'n', round(p_n * coalesce((m->>'random')::numeric, 0) / tot)));
    end if;
    pref := case p_test.source
              when 'hard' then array['hard', 'due', 'learning', 'stale', 'known', 'new']
              when 'studied' then array['hard', 'due', 'learning', 'stale', 'known', 'new']
              else null end;
  end if;

  for g in select * from jsonb_array_elements(groups) loop
    want := least((g->>'n')::int, p_n - cardinality(used));
    if want <= 0 then continue; end if;
    for x in select id, cat, box from pg_temp._pool
              where cat in (select jsonb_array_elements_text(g->'cats')) and not (id = any (used))
              order by r limit want loop
      res := res || jsonb_build_object('card', x.id, 'cat', x.cat, 'box', x.box); used := used || x.id;
    end loop;
  end loop;
  for x in select id, cat, box from pg_temp._pool where not (id = any (used))
            order by case when pref is null then 0 else coalesce(array_position(pref, cat), 9) end,
                     case when p_test.source = 'studied' and cat in ('hard', 'due', 'learning', 'stale', 'known') then 0 else 0 end, r
            limit greatest(p_n - cardinality(used), 0) loop
    res := res || jsonb_build_object('card', x.id, 'cat', x.cat, 'box', x.box); used := used || x.id;
  end loop;
  while jsonb_array_length(res) < p_n and guard < 20 loop
    for x in select id, cat, box from pg_temp._pool order by random() limit p_n - jsonb_array_length(res) loop
      res := res || jsonb_build_object('card', x.id, 'cat', x.cat, 'box', x.box);
    end loop;
    guard := guard + 1;
  end loop;
  return res;
end $$;

-- questions; with mix.auto_methods the word format follows how well the word is known
create or replace function orbit.test_pick(p_child uuid, p_test orbit.study_tests)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m text; n int; items jsonb := '[]'::jsonb; words jsonb; w int := 0; pos int := 0; x uuid; i int := 0; it jsonb;
  order_m text[] := array['flip', 'write', 'quiz', 'match', 'build', 'sentence'];
  auto boolean := coalesce((p_test.mix->>'auto_methods')::boolean, false);
  wordm jsonb := '[]'::jsonb;
begin
  select coalesce(sum(greatest((value#>>'{}')::int, 0)), 0) into w
    from jsonb_each(coalesce(p_test.methods, '{}'::jsonb)) where key in ('flip', 'write', 'quiz', 'match');
  words := orbit.test_words2(p_child, p_test, w);
  if auto then
    -- match: new words, quiz: hard / weak, write: settled words
    for it in select * from jsonb_array_elements(words) loop
      wordm := wordm || jsonb_build_object('card', it->'card', 'cat', it->'cat',
        'method', case when it->>'cat' = 'new' then 'match'
                       when it->>'cat' = 'hard' or (it->>'box')::int <= 2 then 'quiz'
                       else 'write' end);
    end loop;
    for it in select * from jsonb_array_elements(wordm) e
               order by array_position(array['match', 'quiz', 'write'], e->>'method') loop
      items := items || jsonb_build_object('i', i, 'method', it->>'method', 'card', it->'card', 'cat', it->'cat', 'dir', orbit.test_dir(p_test.direction));
      i := i + 1;
    end loop;
  end if;
  foreach m in array order_m loop
    n := greatest(coalesce((p_test.methods->>m)::int, 0), 0);
    if n = 0 then continue; end if;
    if m in ('build', 'sentence') then
      for x in select s.id from orbit.vocab_sentences s
                where s.deck_id = any (p_test.deck_ids) and s.deleted_at is null and s.family_id = p_test.family_id
                order by random() limit n loop
        items := items || jsonb_build_object('i', i, 'method', m, 'sentence', x, 'dir', case when m = 'build' then 'de_fr' else orbit.test_dir(p_test.direction) end);
        i := i + 1;
      end loop;
    elsif not auto then
      for it in select e from jsonb_array_elements(words) with ordinality q(e, o) where o > pos and o <= pos + n order by o loop
        items := items || jsonb_build_object('i', i, 'method', m, 'card', it->'card', 'cat', it->'cat', 'dir', orbit.test_dir(p_test.direction));
        i := i + 1;
      end loop;
      pos := pos + n;
    end if;
  end loop;
  return items;
end $$;

drop function if exists orbit.test_words(uuid, orbit.study_tests, int);
revoke execute on function orbit.test_words2(uuid, orbit.study_tests, int) from public, anon, authenticated;

-- finish: + breakdown by word group
do $$
declare src text;
begin
  src := pg_get_functiondef('orbit.device_test_finish(uuid, int, jsonb)'::regprocedure);
  if position('breakdown' in src) = 0 then
    src := replace(src, 'seconds = greatest(coalesce(p_seconds, 0), 0), finished_at = now()',
      'seconds = greatest(coalesce(p_seconds, 0), 0), finished_at = now(), breakdown = (
         select jsonb_object_agg(z.cat, jsonb_build_object(''n'', z.n, ''good'', z.g)) from (
           select it->>''cat'' cat, count(*) n, count(*) filter (where aa.ok) g
             from jsonb_array_elements(tr.items) it
             left join lateral (select coalesce((a->>''correct'')::boolean, false) ok from jsonb_array_elements(coalesce(p_answers, ''[]''::jsonb)) a
                                 where a->>''card'' = it->>''card'' limit 1) aa on true
            where it ? ''cat'' group by 1) z)');
    execute src;
  end if;
end $$;

-- self study with a source: self | selftest | learn
drop function if exists orbit.device_study_session(timestamptz, int, text, text, uuid[], jsonb);
create or replace function orbit.device_study_session(p_started timestamptz, p_seconds int, p_method text, p_direction text, p_deck_ids uuid[], p_answers jsonb, p_source text default 'self')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare dev orbit.devices := orbit.current_device(); d date; res jsonb; sid uuid; done int; run record; prev jsonb;
  src text := case when p_source in ('self', 'selftest', 'learn') then p_source else 'self' end;
begin
  if dev.id is null or dev.kind <> 'child_phone' then raise exception 'not_allowed'; end if;
  d := orbit.vocab_today(dev.child_id);
  select jsonb_build_object('cards', s.cards, 'known', s.known, 'at', s.ended_at) into prev
    from orbit.vocab_sessions s
   where s.child_id = dev.child_id and s.method = p_method and s.source = src
     and coalesce(s.deck_ids, '{}') = coalesce(p_deck_ids, '{}')
   order by s.ended_at desc limit 1;
  res := orbit.vocab_log(dev.child_id, dev.family_id, p_answers, p_method, p_direction, null);
  if (res->>'n')::int > 0 then
    insert into orbit.vocab_sessions (child_id, family_id, day, started_at, seconds, cards, known, unknown, method, direction, wrong_cards, source, deck_ids)
    values (dev.child_id, dev.family_id, d, coalesce(p_started, now()), greatest(coalesce(p_seconds, 0), 0), (res->>'n')::int, (res->>'good')::int,
            (res->>'n')::int - (res->>'good')::int, coalesce(p_method, 'flip'), p_direction, res->'wrong', src, p_deck_ids)
    returning id into sid;
  end if;
  done := orbit.vocab_done_today(dev.child_id);
  for run in
    select r.id, t.vocab_cards from orbit.task_runs r join orbit.tasks t on t.id = r.task_id
     where r.child_id = dev.child_id and t.vocab_cards is not null and t.test_id is null and r.status in ('open', 'started', 'rejected')
       and coalesce(t.proof, 'none') = 'none' and t.record_minutes is null and t.screenshot_min is null and t.screen_record_minutes is null
       and (r.day = d or t.recurrence = 'once') and not orbit.run_locked(r.id)
  loop
    if done >= run.vocab_cards then perform orbit.auto_approve_run(run.id, done || ' kart çalışıldı'); end if;
  end loop;
  return jsonb_build_object('session_id', sid, 'cards', (res->>'n')::int, 'known', (res->>'good')::int,
                            'unknown', (res->>'n')::int - (res->>'good')::int, 'wrong', res->'wrong', 'done_today', done, 'prev', prev);
end $$;
grant execute on function orbit.device_study_session(timestamptz, int, text, text, uuid[], jsonb, text) to authenticated;

-- device_vocab: add last_at per card (stale detection on the phone)
do $$
declare src text;
begin
  src := pg_get_functiondef('orbit.device_vocab()'::regprocedure);
  if position('''last''' in src) = 0 then
    src := replace(src, '''wrong'', coalesce(p.wrong_count, 0)', '''wrong'', coalesce(p.wrong_count, 0), ''last'', p.last_at');
    execute src;
  end if;
end $$;
