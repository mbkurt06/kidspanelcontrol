-- Study tests: question generation, answer logging, task reward computation.

alter table orbit.test_runs add column if not exists items jsonb not null default '[]'::jsonb;
alter table orbit.test_runs add column if not exists status text not null default 'done';
alter table orbit.test_runs add column if not exists day date;
alter table orbit.test_runs alter column finished_at drop default;
create index if not exists test_runs_task_run_idx on orbit.test_runs (task_run_id);
create index if not exists test_runs_child_idx on orbit.test_runs (child_id, started_at desc);
create index if not exists vocab_answers_child_idx on orbit.vocab_answers (child_id, at desc);
create index if not exists vocab_answers_card_idx on orbit.vocab_answers (child_id, card_id);

-- auto approve with an optional minutes override (test result)
drop function if exists orbit.auto_approve_run(uuid, text);
create or replace function orbit.auto_approve_run(p_run uuid, p_note text, p_minutes int default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r orbit.task_runs; t orbit.tasks; g orbit.task_groups; mins int; validity text; v_on date; exp date; gid uuid;
  today date := (now() at time zone 'Europe/Berlin')::date;
begin
  select * into r from orbit.task_runs where id = p_run for update;
  if r.id is null or r.status not in ('open', 'started', 'rejected', 'submitted') then return; end if;
  select * into t from orbit.tasks where id = r.task_id;
  if t.group_id is not null then select * into g from orbit.task_groups where id = t.group_id; end if;
  mins := coalesce(p_minutes, t.reward_minutes); validity := t.reward_validity;
  perform set_config('orbit.grant_bypass', '1', true);
  if g.id is null and mins is not null and mins > 0 and coalesce(cardinality(t.earn_links), 0) = 0 then
    if validity = 'today' then
      gid := orbit.give_time(r.child_id, mins, t.use_mode, t.use_within_minutes, t.title, 'task', t.created_by, true);
      update orbit.time_grants set task_run_id = r.id where id = gid;
    else
      v_on := case validity when 'tomorrow' then today + 1 when 'date' then coalesce(t.reward_date, today) else null end;
      exp := case when validity = 'wallet' and t.reward_expires_days is not null then today + t.reward_expires_days end;
      insert into orbit.time_grants (child_id, minutes, valid_on, expires_on, source, note, created_by, task_run_id, vault)
      values (r.child_id, mins, v_on, exp, 'task', t.title, t.created_by, r.id, validity = 'vault')
      returning id into gid;
    end if;
  end if;
  perform set_config('orbit.grant_bypass', '', true);
  update orbit.task_runs
     set status = 'approved', submitted_at = coalesce(submitted_at, now()), decided_at = now(), decided_by = null,
         reject_note = null, granted_minutes = mins, grant_id = gid, reward_text = t.reward_text
   where id = r.id;
  if t.assign_mode = 'first' then
    update orbit.task_runs set status = 'claimed'
     where task_id = t.id and id <> r.id and day = r.day and status in ('open', 'started', 'rejected', 'submitted');
  end if;
  update orbit.agenda_items set status = 'done', completed_at = now(), updated_at = now()
   where task_id = t.id and child_id = r.child_id and status <> 'done';
  if g.id is not null then perform orbit.group_settle(g.id, r.child_id, r.day, false); end if;
  insert into orbit.events (family_id, child_id, type, payload)
  values (t.family_id, r.child_id, 'task_submitted', jsonb_build_object('run_id', r.id, 'title', t.title, 'auto', true, 'note', p_note));
end $$;

-- fail a run now (test below the bar, no attempts left): penalty + expired
create or replace function orbit.fail_run(p_run uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare r orbit.task_runs; t orbit.tasks; today date := (now() at time zone 'Europe/Berlin')::date; validity text;
begin
  select * into r from orbit.task_runs where id = p_run for update;
  if r.id is null or r.status not in ('open', 'started', 'rejected', 'submitted') then return; end if;
  select * into t from orbit.tasks where id = r.task_id;
  perform set_config('orbit.grant_bypass', '1', true);
  if coalesce(t.fail_minutes, 0) > 0 and not exists (select 1 from orbit.time_grants tg where tg.task_run_id = r.id and tg.source = 'task_penalty') then
    insert into orbit.time_grants (child_id, minutes, valid_on, expires_on, source, note, created_by, task_run_id, vault)
    values (r.child_id, -t.fail_minutes, case when t.fail_target = 'today' then today end, null, 'task_penalty',
            'Test geçilemedi: ' || t.title, t.created_by, r.id, t.fail_target = 'vault');
  end if;
  perform set_config('orbit.grant_bypass', '', true);
  update orbit.task_runs set status = 'expired', reject_note = p_note, decided_at = now(), submitted_at = coalesce(submitted_at, now())
   where id = r.id;
  insert into orbit.events (family_id, child_id, type, payload)
  values (t.family_id, r.child_id, 'task_submitted', jsonb_build_object('run_id', r.id, 'title', t.title, 'auto', true, 'failed', true, 'note', p_note));
end $$;

-- spaced repetition update for one answer
create or replace function orbit.vocab_mark(p_child uuid, p_family uuid, p_card uuid, p_ok boolean, p_day date)
returns void language plpgsql security definer set search_path = '' as $$
declare b int;
begin
  select box into b from orbit.vocab_progress where child_id = p_child and card_id = p_card;
  b := case when p_ok then least(coalesce(b, 0) + 1, 5) else 1 end;
  insert into orbit.vocab_progress (child_id, card_id, family_id, box, due_on, right_count, wrong_count, last_at)
  values (p_child, p_card, p_family, b, p_day + (array[1, 3, 7, 14, 30])[b], case when p_ok then 1 else 0 end, case when p_ok then 0 else 1 end, now())
  on conflict (child_id, card_id) do update
    set box = excluded.box, due_on = excluded.due_on, last_at = now(),
        right_count = vocab_progress.right_count + excluded.right_count,
        wrong_count = vocab_progress.wrong_count + excluded.wrong_count;
end $$;

create or replace function orbit._take(p_src uuid[], p_excl uuid[], p_n int)
returns uuid[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(x order by o), '{}') from (
    select x, o from unnest(coalesce(p_src, '{}')) with ordinality u(x, o)
     where not (x = any (coalesce(p_excl, '{}'))) order by o limit greatest(p_n, 0)) z
$$;

-- pick p_n words for a test by its source / mix rule
create or replace function orbit.test_words(p_child uuid, p_test orbit.study_tests, p_n int)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare picked uuid[] := '{}'; res uuid[] := '{}'; a_hard uuid[]; a_easy uuid[]; a_new uuid[]; a_all uuid[]; a_seen uuid[];
  mh int; mn int; me int; mr int; ms int; pref uuid[]; guard int := 0;
begin
  if coalesce(p_n, 0) <= 0 then return res; end if;
  if p_test.source = 'pick' then
    select coalesce(array_agg(x::uuid), '{}') into picked from jsonb_array_elements_text(coalesce(p_test.mix->'cards', '[]'::jsonb)) x;
  end if;
  with pool as (
    select k.id, random() r,
           case when p.card_id is null then 'new'
                when p.wrong_count > 0 and (p.box <= 2 or p.wrong_count >= p.right_count) then 'hard'
                else 'easy' end cat
      from orbit.vocab_cards k
      left join orbit.vocab_progress p on p.card_id = k.id and p.child_id = p_child
     where k.deleted_at is null and k.family_id = p_test.family_id
       and (case when p_test.source = 'pick' then k.id = any (picked) else k.deck_id = any (p_test.deck_ids) end))
  select coalesce(array_agg(id order by r) filter (where cat = 'hard'), '{}'),
         coalesce(array_agg(id order by r) filter (where cat = 'easy'), '{}'),
         coalesce(array_agg(id order by r) filter (where cat = 'new'), '{}'),
         coalesce(array_agg(id order by r) filter (where cat <> 'new'), '{}'),
         coalesce(array_agg(id order by r), '{}')
    into a_hard, a_easy, a_new, a_seen, a_all from pool;
  if cardinality(a_all) = 0 then return res; end if;

  mh := greatest(coalesce((p_test.mix->>'hard')::int, 0), 0);
  mn := greatest(coalesce((p_test.mix->>'new')::int, 0), 0);
  me := greatest(coalesce((p_test.mix->>'easy')::int, 0), 0);
  mr := greatest(coalesce((p_test.mix->>'random')::int, 0), 0);
  ms := mh + mn + me + mr;
  if ms > 0 and p_test.source <> 'pick' then
    res := res || orbit._take(a_hard, res, round(p_n::numeric * mh / ms)::int);
    res := res || orbit._take(a_new, res, round(p_n::numeric * mn / ms)::int);
    res := res || orbit._take(a_easy, res, round(p_n::numeric * me / ms)::int);
    res := res || orbit._take(a_all, res, least(p_n - cardinality(res), round(p_n::numeric * mr / ms)::int));
  end if;
  pref := case p_test.source
            when 'hard' then a_hard || a_easy || a_new
            when 'studied' then a_seen || a_new
            else a_all end;
  res := res || orbit._take(pref, res, p_n - cardinality(res));
  -- small pools: reuse words so every method gets its questions
  while cardinality(res) < p_n and guard < 20 loop
    res := res || orbit._take((select array_agg(x order by random()) from unnest(a_all) x), '{}', p_n - cardinality(res));
    guard := guard + 1;
  end loop;
  return res[1:p_n];
end $$;

create or replace function orbit.test_dir(p_dir text)
returns text language sql volatile set search_path = '' as $$
  select case when p_dir in ('fr_de', 'de_fr') then p_dir when random() < 0.5 then 'fr_de' else 'de_fr' end
$$;

-- build the question list: [{i, method, card|sentence, dir}]
create or replace function orbit.test_pick(p_child uuid, p_test orbit.study_tests)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m text; n int; items jsonb := '[]'::jsonb; words uuid[]; w int := 0; pos int := 1; x uuid; i int := 0;
  order_m text[] := array['flip', 'write', 'quiz', 'match', 'build', 'sentence'];
begin
  select coalesce(sum(greatest((value#>>'{}')::int, 0)), 0) into w
    from jsonb_each(coalesce(p_test.methods, '{}'::jsonb)) where key in ('flip', 'write', 'quiz', 'match');
  words := orbit.test_words(p_child, p_test, w);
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
    else
      for x in select unnest(words[pos:pos + n - 1]) loop
        items := items || jsonb_build_object('i', i, 'method', m, 'card', x, 'dir', orbit.test_dir(p_test.direction));
        i := i + 1;
      end loop;
      pos := pos + n;
    end if;
  end loop;
  return items;
end $$;

-- log answers + progress; returns counts
create or replace function orbit.vocab_log(p_child uuid, p_family uuid, p_answers jsonb, p_method text, p_direction text, p_test_run uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare x jsonb; ok boolean; d date := orbit.vocab_today(p_child); n int := 0; good int := 0; wrong jsonb := '[]'::jsonb; c uuid; s uuid;
begin
  for x in select * from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) loop
    c := null; s := null;
    if x ? 'card' and x->>'card' is not null then
      select id into c from orbit.vocab_cards where id = (x->>'card')::uuid and family_id = p_family;
    end if;
    if x ? 'sentence' and x->>'sentence' is not null then
      select id into s from orbit.vocab_sentences where id = (x->>'sentence')::uuid and family_id = p_family;
    end if;
    if c is null and s is null then continue; end if;
    ok := coalesce((x->>'correct')::boolean, (x->>'known')::boolean, false);
    n := n + 1;
    if ok then good := good + 1; else wrong := wrong || to_jsonb(coalesce(c, s)::text); end if;
    insert into orbit.vocab_answers (family_id, child_id, card_id, sentence_id, method, direction, correct, given, test_run_id)
    values (p_family, p_child, c, s, coalesce(x->>'method', p_method), coalesce(x->>'dir', p_direction), ok, left(x->>'given', 300), p_test_run);
    if c is not null then perform orbit.vocab_mark(p_child, p_family, c, ok, d); end if;
  end loop;
  return jsonb_build_object('n', n, 'good', good, 'wrong', wrong);
end $$;

-- self study session (all 6 methods)
create or replace function orbit.device_study_session(p_started timestamptz, p_seconds int, p_method text, p_direction text, p_deck_ids uuid[], p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare dev orbit.devices := orbit.current_device(); d date; res jsonb; sid uuid; done int; run record; prev jsonb;
begin
  if dev.id is null or dev.kind <> 'child_phone' then raise exception 'not_allowed'; end if;
  d := orbit.vocab_today(dev.child_id);
  select jsonb_build_object('cards', s.cards, 'known', s.known, 'at', s.ended_at) into prev
    from orbit.vocab_sessions s
   where s.child_id = dev.child_id and s.method = p_method and s.source = 'self'
     and coalesce(s.deck_ids, '{}') = coalesce(p_deck_ids, '{}')
   order by s.ended_at desc limit 1;
  res := orbit.vocab_log(dev.child_id, dev.family_id, p_answers, p_method, p_direction, null);
  if (res->>'n')::int > 0 then
    insert into orbit.vocab_sessions (child_id, family_id, day, started_at, seconds, cards, known, unknown, method, direction, wrong_cards, source, deck_ids)
    values (dev.child_id, dev.family_id, d, coalesce(p_started, now()), greatest(coalesce(p_seconds, 0), 0), (res->>'n')::int, (res->>'good')::int,
            (res->>'n')::int - (res->>'good')::int, coalesce(p_method, 'flip'), p_direction, res->'wrong', 'self', p_deck_ids)
    returning id into sid;
  end if;
  done := orbit.vocab_done_today(dev.child_id);
  -- legacy "kelime kartları" tasks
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

-- test info for a task run (device_tasks / panel)
create or replace function orbit.task_test_info(p_run uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when st.id is null then null else jsonb_build_object(
    'id', st.id, 'name', st.name, 'subject', st.subject, 'methods', st.methods, 'direction', st.direction,
    'reward_mode', st.reward_mode, 'pass_pct', st.pass_pct, 'attempts', st.attempts,
    'max_minutes', coalesce(t.reward_minutes, st.reward_minutes),
    'questions', (select coalesce(sum(greatest((value#>>'{}')::int, 0)), 0) from jsonb_each(st.methods)),
    'used', (select count(*) from orbit.test_runs x where x.task_run_id = r.id and x.status = 'done'),
    'pending', (select x.id from orbit.test_runs x where x.task_run_id = r.id and x.status = 'started' order by x.started_at desc limit 1),
    'last', (select jsonb_build_object('correct', x.correct, 'questions', x.questions, 'earned', x.earned_minutes, 'passed', x.passed, 'at', x.finished_at)
               from orbit.test_runs x where x.task_run_id = r.id and x.status = 'done' order by x.finished_at desc limit 1)) end
    from orbit.task_runs r join orbit.tasks t on t.id = r.task_id
    left join orbit.study_tests st on st.id = t.test_id
   where r.id = p_run
$$;

-- start (or resume) the test of a task run
create or replace function orbit.device_test_start(p_run uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare dev orbit.devices := orbit.current_device(); r orbit.task_runs; t orbit.tasks; st orbit.study_tests; tr orbit.test_runs; used int;
begin
  if dev.id is null or dev.kind <> 'child_phone' then raise exception 'not_allowed'; end if;
  select * into r from orbit.task_runs where id = p_run and child_id = dev.child_id;
  if r.id is null then raise exception 'not_allowed'; end if;
  select * into t from orbit.tasks where id = r.task_id;
  select * into st from orbit.study_tests where id = t.test_id;
  if st.id is null then raise exception 'no_test'; end if;
  if r.status not in ('open', 'started', 'rejected') then raise exception 'closed'; end if;
  if orbit.run_locked(r.id) then raise exception 'locked'; end if;
  select * into tr from orbit.test_runs where task_run_id = r.id and status = 'started' order by started_at desc limit 1;
  if tr.id is null then
    select count(*) into used from orbit.test_runs where task_run_id = r.id and status = 'done';
    if used >= greatest(st.attempts, 1) then raise exception 'no_attempts'; end if;
    insert into orbit.test_runs (family_id, child_id, test_id, task_run_id, attempt, questions, items, status, day, started_at, finished_at)
    values (dev.family_id, dev.child_id, st.id, r.id, used + 1, 0, orbit.test_pick(dev.child_id, st), 'started', orbit.vocab_today(dev.child_id), now(), null)
    returning * into tr;
    update orbit.test_runs set questions = jsonb_array_length(items) where id = tr.id returning * into tr;
    update orbit.task_runs set status = 'started' where id = r.id and status = 'open';
  end if;
  return jsonb_build_object('test_run_id', tr.id, 'attempt', tr.attempt, 'attempts', st.attempts, 'items', tr.items,
    'name', st.name, 'subject', st.subject, 'reward_mode', st.reward_mode, 'pass_pct', st.pass_pct,
    'max_minutes', coalesce(t.reward_minutes, st.reward_minutes), 'questions', tr.questions, 'title', t.title);
end $$;

-- finish: log answers, compute reward, settle the task run
create or replace function orbit.device_test_finish(p_test_run uuid, p_seconds int, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare dev orbit.devices := orbit.current_device(); tr orbit.test_runs; st orbit.study_tests; r orbit.task_runs; t orbit.tasks;
  res jsonb; q int; good int; mx int; earned int; v_passed boolean; pct int; used int; left_ int; other_proof boolean; note text; outcome text;
begin
  if dev.id is null or dev.kind <> 'child_phone' then raise exception 'not_allowed'; end if;
  select * into tr from orbit.test_runs where id = p_test_run and child_id = dev.child_id for update;
  if tr.id is null then raise exception 'not_allowed'; end if;
  if tr.status <> 'started' then
    return jsonb_build_object('correct', tr.correct, 'questions', tr.questions, 'earned', tr.earned_minutes, 'passed', tr.passed, 'repeat', true);
  end if;
  select * into st from orbit.study_tests where id = tr.test_id;
  select * into r from orbit.task_runs where id = tr.task_run_id;
  select * into t from orbit.tasks where id = r.task_id;
  res := orbit.vocab_log(dev.child_id, dev.family_id, p_answers, 'test', st.direction, tr.id);
  q := greatest(tr.questions, 1);
  good := least((res->>'good')::int, q);
  pct := round(good * 100.0 / q)::int;
  mx := greatest(coalesce(t.reward_minutes, st.reward_minutes, 0), 0);
  if st.reward_mode = 'bar' then
    v_passed := pct >= coalesce(st.pass_pct, 80);
    earned := case when v_passed then mx else 0 end;
  else
    v_passed := true;
    earned := floor(mx::numeric * good / q)::int;
  end if;
  update orbit.test_runs set status = 'done', correct = good, earned_minutes = earned, passed = v_passed,
         seconds = greatest(coalesce(p_seconds, 0), 0), finished_at = now()
   where id = tr.id;
  insert into orbit.vocab_sessions (child_id, family_id, day, started_at, seconds, cards, known, unknown, method, direction, wrong_cards, source, test_run_id, deck_ids)
  values (dev.child_id, dev.family_id, orbit.vocab_today(dev.child_id), coalesce(tr.started_at, now()), greatest(coalesce(p_seconds, 0), 0),
          (res->>'n')::int, (res->>'good')::int, (res->>'n')::int - (res->>'good')::int, 'test', st.direction, res->'wrong',
          case when r.id is null then 'test' else 'task' end, tr.id, st.deck_ids);
  select count(*) into used from orbit.test_runs where task_run_id = tr.task_run_id and status = 'done';
  left_ := greatest(st.attempts - used, 0);
  note := 'Test: ' || good || '/' || q || ' doğru (%' || pct || ')';
  outcome := 'none';
  if r.id is not null and r.status in ('open', 'started', 'rejected', 'submitted') then
    other_proof := coalesce(t.proof, 'none') <> 'none' or t.record_minutes is not null or t.screenshot_min is not null or t.screen_record_minutes is not null;
    if v_passed then
      if other_proof then
        update orbit.task_runs set status = 'submitted', submitted_at = now(), granted_minutes = earned, reject_note = null where id = r.id;
        outcome := 'submitted';
      else
        perform orbit.auto_approve_run(r.id, note || ' · ' || earned || ' dk', earned);
        outcome := 'approved';
      end if;
    elsif left_ > 0 then
      update orbit.task_runs set status = 'rejected', reject_note = note || ' · baraj %' || st.pass_pct, attempts = attempts + 1 where id = r.id;
      outcome := 'retry';
    else
      perform orbit.fail_run(r.id, note || ' · baraj %' || st.pass_pct);
      outcome := 'failed';
    end if;
  end if;
  return jsonb_build_object('correct', good, 'questions', q, 'pct', pct, 'earned', earned, 'passed', v_passed, 'max', mx,
    'mode', st.reward_mode, 'pass_pct', st.pass_pct, 'attempts_left', left_, 'outcome', outcome, 'wrong', res->'wrong');
end $$;

-- device_vocab: book units, sentences, today stats, recent sessions
create or replace function orbit.device_vocab()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare dev orbit.devices := orbit.current_device(); ch orbit.children; d date;
begin
  if dev.id is null or dev.kind <> 'child_phone' then raise exception 'not_allowed'; end if;
  select * into ch from orbit.children where id = dev.child_id;
  d := orbit.vocab_today(ch.id);
  return jsonb_build_object(
    'settings', ch.vocab_settings,
    'today', d,
    'done_today', orbit.vocab_done_today(ch.id),
    'stats', (select jsonb_build_object('seconds', coalesce(sum(seconds), 0), 'questions', coalesce(sum(cards), 0),
                                        'right', coalesce(sum(known), 0), 'wrong', coalesce(sum(unknown), 0))
                from orbit.vocab_sessions where child_id = ch.id and day = d),
    'recent', coalesce((select jsonb_agg(z order by (z->>'at') desc) from (
        select jsonb_build_object('id', s.id, 'at', s.ended_at, 'method', s.method, 'direction', s.direction, 'source', s.source,
                                  'decks', to_jsonb(coalesce(s.deck_ids, '{}')), 'cards', s.cards, 'known', s.known, 'wrong', s.wrong_cards) z
          from orbit.vocab_sessions s where s.child_id = ch.id order by s.ended_at desc limit 40) q), '[]'::jsonb),
    'decks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d2.id, 'name', d2.name, 'mine', d2.created_by_child = ch.id, 'book', d2.book, 'unit', d2.unit_no,
        'by', coalesce((select c2.name from orbit.children c2 where c2.id = d2.created_by_child), 'Ebeveyn'),
        'study', exists (select 1 from orbit.vocab_study s where s.child_id = ch.id and s.deck_id = d2.id),
        'cards', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', k.id, 'fr', k.fr, 'de', k.de, 'ex', k.example, 'mine', k.created_by_child = ch.id, 'opt', k.optional,
            'box', coalesce(p.box, 0), 'due', p.due_on, 'right', coalesce(p.right_count, 0), 'wrong', coalesce(p.wrong_count, 0)
          ) order by k.sort nulls last, k.created_at)
          from orbit.vocab_cards k
          left join orbit.vocab_progress p on p.card_id = k.id and p.child_id = ch.id
          where k.deck_id = d2.id and k.deleted_at is null), '[]'::jsonb),
        'sentences', coalesce((
          select jsonb_agg(jsonb_build_object('id', s.id, 'fr', s.fr, 'de', s.de) order by s.sort nulls last, s.created_at)
            from orbit.vocab_sentences s where s.deck_id = d2.id and s.deleted_at is null), '[]'::jsonb)
      ) order by d2.book nulls last, d2.unit_no nulls last, d2.sort nulls last, d2.created_at desc)
      from orbit.vocab_decks d2 where d2.family_id = ch.family_id and d2.deleted_at is null), '[]'::jsonb)
  );
end $$;

grant execute on function orbit.device_study_session(timestamptz, int, text, text, uuid[], jsonb) to authenticated;
grant execute on function orbit.device_test_start(uuid) to authenticated;
grant execute on function orbit.device_test_finish(uuid, int, jsonb) to authenticated;
grant execute on function orbit.task_test_info(uuid) to authenticated;
revoke execute on function orbit.auto_approve_run(uuid, text, int) from public, anon, authenticated;
revoke execute on function orbit.fail_run(uuid, text) from public, anon, authenticated;
revoke execute on function orbit.vocab_mark(uuid, uuid, uuid, boolean, date) from public, anon, authenticated;
revoke execute on function orbit.vocab_log(uuid, uuid, jsonb, text, text, uuid) from public, anon, authenticated;
revoke execute on function orbit.test_words(uuid, orbit.study_tests, int) from public, anon, authenticated;
revoke execute on function orbit.test_pick(uuid, orbit.study_tests) from public, anon, authenticated;

-- device_tasks: expose the test of a "Ders · test" task
do $$
declare src text;
begin
  src := pg_get_functiondef('orbit.device_tasks(date)'::regprocedure);
  if position('task_test_info' in src) = 0 then
    src := replace(src, '''per_task'', coalesce(g.per_task, false),', '''test'', orbit.task_test_info(r.id), ''test_id'', t.test_id, ''per_task'', coalesce(g.per_task, false),');
    execute src;
  end if;
end $$;
