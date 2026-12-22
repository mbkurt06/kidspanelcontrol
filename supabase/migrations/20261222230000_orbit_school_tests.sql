-- School tests / exams: item bank (grammar, reading, writing), sections with points, time limit, grade 1–6

create table if not exists orbit.study_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references orbit.families(id) on delete cascade,
  deck_id uuid not null references orbit.vocab_decks(id) on delete cascade,
  type text not null check (type in ('conj', 'adjtable', 'adjagree', 'order', 'reading', 'writing')),
  data jsonb not null,
  sort int,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists study_items_deck_idx on orbit.study_items (deck_id, type);
alter table orbit.study_items enable row level security;
drop policy if exists parent_all on orbit.study_items;
create policy parent_all on orbit.study_items for all to authenticated
  using (family_id = orbit.parent_family()) with check (family_id = orbit.parent_family());

alter table orbit.study_tests add column if not exists kind text not null default 'practice';
alter table orbit.study_tests add column if not exists sections jsonb;
alter table orbit.study_tests add column if not exists time_limit_min int;
alter table orbit.study_tests add column if not exists grade_scale jsonb;
alter table orbit.study_tests add column if not exists reward_by_grade jsonb;
alter table orbit.study_tests add column if not exists pass_grade int not null default 3;

alter table orbit.test_runs add column if not exists score numeric;
alter table orbit.test_runs add column if not exists max_score numeric;
alter table orbit.test_runs add column if not exists grade int;
alter table orbit.test_runs add column if not exists section_scores jsonb;
alter table orbit.test_runs add column if not exists needs_review boolean not null default false;
alter table orbit.test_runs add column if not exists review_points numeric;
alter table orbit.test_runs add column if not exists answers jsonb;

alter table orbit.vocab_answers add column if not exists item_id uuid;

-- default German grade scale: % → grade
create or replace function orbit.grade_for(p_pct numeric, p_scale jsonb)
returns int language sql immutable set search_path = '' as $$
  select coalesce((select (e->>'grade')::int from jsonb_array_elements(coalesce(p_scale,
      '[{"min":87.5,"grade":1},{"min":75,"grade":2},{"min":62.5,"grade":3},{"min":50,"grade":4},{"min":25,"grade":5},{"min":0,"grade":6}]'::jsonb)) e
    where p_pct >= (e->>'min')::numeric order by (e->>'min')::numeric desc limit 1), 6)
$$;

-- pick questions for a school test / exam: sections [{type, count, points, title}]
create or replace function orbit.school_pick(p_child uuid, p_test orbit.study_tests)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare sec jsonb; si int := 0; n int; pts numeric; items jsonb := '[]'::jsonb; i int := 0; x record; decks uuid[] := orbit.test_decks(p_child, p_test);
  words jsonb; w jsonb;
begin
  for sec in select * from jsonb_array_elements(coalesce(p_test.sections, '[]'::jsonb)) loop
    n := greatest(coalesce((sec->>'count')::int, 0), 0);
    pts := greatest(coalesce((sec->>'points')::numeric, n), 0);
    if n = 0 then si := si + 1; continue; end if;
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
      for x in select it.id, it.data from orbit.study_items it
                where it.deck_id = any (decks) and it.deleted_at is null and it.type = sec->>'type'
                order by random() limit n loop
        items := items || jsonb_build_object('i', i, 'sec', si, 'method', sec->>'type', 'item', x.id, 'data', x.data, 'points', round(pts / n, 2));
        i := i + 1;
      end loop;
    end if;
    si := si + 1;
  end loop;
  return items;
end $$;
revoke execute on function orbit.school_pick(uuid, orbit.study_tests) from public, anon, authenticated;

-- log answers: + study item answers
create or replace function orbit.vocab_log(p_child uuid, p_family uuid, p_answers jsonb, p_method text, p_direction text, p_test_run uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare x jsonb; ok boolean; d date := orbit.vocab_today(p_child); n int := 0; good int := 0; wrong jsonb := '[]'::jsonb; c uuid; s uuid; it uuid;
begin
  for x in select * from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) loop
    c := null; s := null; it := null;
    if x ? 'card' and x->>'card' is not null then
      select id into c from orbit.vocab_cards where id = (x->>'card')::uuid and family_id = p_family;
    end if;
    if x ? 'sentence' and x->>'sentence' is not null then
      select id into s from orbit.vocab_sentences where id = (x->>'sentence')::uuid and family_id = p_family;
    end if;
    if x ? 'item' and x->>'item' is not null then
      select id into it from orbit.study_items where id = (x->>'item')::uuid and family_id = p_family;
    end if;
    if c is null and s is null and it is null then continue; end if;
    ok := coalesce((x->>'correct')::boolean, (x->>'known')::boolean, false);
    n := n + 1;
    if ok then good := good + 1; else wrong := wrong || to_jsonb(coalesce(c, s, it)::text); end if;
    insert into orbit.vocab_answers (family_id, child_id, card_id, sentence_id, item_id, method, direction, correct, given, test_run_id)
    values (p_family, p_child, c, s, it, coalesce(x->>'method', p_method), coalesce(x->>'dir', p_direction), ok, left(x->>'given', 2000), p_test_run);
    if c is not null then perform orbit.vocab_mark(p_child, p_family, c, ok, d); end if;
  end loop;
  return jsonb_build_object('n', n, 'good', good, 'wrong', wrong);
end $$;

-- minutes for a school result
create or replace function orbit.school_minutes(p_test orbit.study_tests, p_max int, p_pct numeric, p_grade int)
returns int language sql immutable set search_path = '' as $$
  select case p_test.reward_mode
    when 'bar' then case when p_grade <= coalesce(p_test.pass_grade, 3) then p_max else 0 end
    when 'grade' then least(coalesce((p_test.reward_by_grade->>p_grade::text)::int, 0), greatest(p_max, coalesce((p_test.reward_by_grade->>p_grade::text)::int, 0)))
    else floor(p_max * p_pct / 100)::int end
$$;

-- settle a task run with a computed result
create or replace function orbit.settle_test_task(p_run uuid, p_passed boolean, p_minutes int, p_note text, p_left int, p_retry_note text)
returns text language plpgsql security definer set search_path = '' as $$
declare r orbit.task_runs; t orbit.tasks; other_proof boolean;
begin
  select * into r from orbit.task_runs where id = p_run;
  if r.id is null or r.status not in ('open', 'started', 'rejected', 'submitted') then return 'none'; end if;
  select * into t from orbit.tasks where id = r.task_id;
  other_proof := coalesce(t.proof, 'none') <> 'none' or t.record_minutes is not null or t.screenshot_min is not null or t.screen_record_minutes is not null;
  if p_passed then
    if other_proof then
      update orbit.task_runs set status = 'submitted', submitted_at = now(), granted_minutes = p_minutes, reject_note = null where id = r.id;
      return 'submitted';
    end if;
    perform orbit.auto_approve_run(r.id, p_note, p_minutes);
    return 'approved';
  elsif p_left > 0 then
    update orbit.task_runs set status = 'rejected', reject_note = p_retry_note, attempts = attempts + 1 where id = r.id;
    return 'retry';
  end if;
  perform orbit.fail_run(r.id, p_retry_note);
  return 'failed';
end $$;
revoke execute on function orbit.settle_test_task(uuid, boolean, int, text, int, text) from public, anon, authenticated;

-- start: school kinds use sections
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
    values (dev.family_id, dev.child_id, st.id, r.id, used + 1, 0,
            case when st.kind = 'practice' then orbit.test_pick(dev.child_id, st) else orbit.school_pick(dev.child_id, st) end,
            'started', orbit.vocab_today(dev.child_id), now(), null)
    returning * into tr;
    update orbit.test_runs set questions = jsonb_array_length(items) where id = tr.id returning * into tr;
    update orbit.task_runs set status = 'started' where id = r.id and status = 'open';
  end if;
  return jsonb_build_object('test_run_id', tr.id, 'attempt', tr.attempt, 'attempts', st.attempts, 'items', tr.items,
    'name', st.name, 'subject', st.subject, 'reward_mode', st.reward_mode, 'pass_pct', st.pass_pct,
    'max_minutes', coalesce(t.reward_minutes, st.reward_minutes), 'questions', tr.questions, 'title', t.title,
    'kind', st.kind, 'sections', coalesce(st.sections, '[]'::jsonb), 'time_limit_min', st.time_limit_min,
    'started_at', tr.started_at, 'pass_grade', st.pass_grade);
end $$;

-- finish
create or replace function orbit.device_test_finish(p_test_run uuid, p_seconds int, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare dev orbit.devices := orbit.current_device(); tr orbit.test_runs; st orbit.study_tests; r orbit.task_runs; t orbit.tasks;
  res jsonb; q int; good int; mx int; earned int; v_passed boolean; pct numeric; used int; left_ int; note text; outcome text := 'none';
  v_score numeric := 0; maxs numeric := 0; v_grade int; review boolean := false; secs jsonb := '{}'::jsonb; it jsonb; a jsonb; f numeric; k text;
begin
  if dev.id is null or dev.kind <> 'child_phone' then raise exception 'not_allowed'; end if;
  select * into tr from orbit.test_runs where id = p_test_run and child_id = dev.child_id for update;
  if tr.id is null then raise exception 'not_allowed'; end if;
  if tr.status <> 'started' then
    return jsonb_build_object('correct', tr.correct, 'questions', tr.questions, 'earned', tr.earned_minutes, 'passed', tr.passed, 'repeat', true,
      'score', tr.score, 'max_score', tr.max_score, 'grade', tr.grade, 'needs_review', tr.needs_review);
  end if;
  select * into st from orbit.study_tests where id = tr.test_id;
  select * into r from orbit.task_runs where id = tr.task_run_id;
  select * into t from orbit.tasks where id = r.task_id;
  if r.status = 'expired' and r.decided_at is null and orbit.reopen_run(r.id) then
    select * into r from orbit.task_runs where id = r.id;
  end if;
  res := orbit.vocab_log(dev.child_id, dev.family_id, p_answers, 'test', st.direction, tr.id);
  q := greatest(tr.questions, 1);
  good := least((res->>'good')::int, q);
  mx := greatest(coalesce(t.reward_minutes, st.reward_minutes, 0), 0);
  select count(*) into used from orbit.test_runs where task_run_id = tr.task_run_id and status = 'done';
  left_ := greatest(st.attempts - used - 1, 0);

  if st.kind = 'practice' then
    pct := round(good * 100.0 / q);
    if st.reward_mode = 'bar' then v_passed := pct >= coalesce(st.pass_pct, 80); earned := case when v_passed then mx else 0 end;
    else v_passed := true; earned := floor(mx::numeric * good / q)::int; end if;
    note := 'Test: ' || good || '/' || q || ' doğru (%' || pct || ')';
  else
    -- school: every item has points; the phone sends a score fraction (0..1) per item
    for it in select * from jsonb_array_elements(tr.items) loop
      select e into a from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) e where (e->>'i')::int = (it->>'i')::int limit 1;
      f := least(greatest(coalesce((a->>'score')::numeric, case when coalesce((a->>'correct')::boolean, false) then 1 else 0 end), 0), 1);
      if it->>'method' = 'writing' then review := true; end if;
      v_score := v_score + f * (it->>'points')::numeric;
      maxs := maxs + (it->>'points')::numeric;
      k := it->>'sec';
      secs := jsonb_set(secs, array[k], jsonb_build_object(
        'score', coalesce((secs->k->>'score')::numeric, 0) + f * (it->>'points')::numeric,
        'max', coalesce((secs->k->>'max')::numeric, 0) + (it->>'points')::numeric));
    end loop;
    v_score := round(v_score, 1);
    pct := case when maxs > 0 then v_score * 100 / maxs else 0 end;
    v_grade := orbit.grade_for(pct, st.grade_scale);
    earned := orbit.school_minutes(st, mx, pct, v_grade);
    v_passed := case when st.reward_mode = 'bar' then v_grade <= coalesce(st.pass_grade, 3) else true end;
    note := st.name || ': ' || v_score || '/' || maxs || ' puan · not ' || v_grade;
  end if;

  update orbit.test_runs set status = 'done', correct = good, earned_minutes = earned, passed = v_passed,
         seconds = greatest(coalesce(p_seconds, 0), 0), finished_at = now(),
         score = case when st.kind = 'practice' then null else v_score end, max_score = case when st.kind = 'practice' then null else maxs end,
         grade = v_grade, section_scores = case when st.kind = 'practice' then null else secs end, needs_review = review, answers = p_answers,
         breakdown = (
           select jsonb_object_agg(z.cat, jsonb_build_object('n', z.n, 'good', z.g)) from (
             select it2->>'cat' cat, count(*) n, count(*) filter (where aa.ok) g
               from jsonb_array_elements(tr.items) it2
               left join lateral (select coalesce((a2->>'correct')::boolean, false) ok from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) a2
                                   where a2->>'card' = it2->>'card' limit 1) aa on true
              where it2 ? 'cat' group by 1) z)
   where id = tr.id;
  insert into orbit.vocab_sessions (child_id, family_id, day, started_at, seconds, cards, known, unknown, method, direction, wrong_cards, source, test_run_id, deck_ids)
  values (dev.child_id, dev.family_id, orbit.vocab_today(dev.child_id), coalesce(tr.started_at, now()), greatest(coalesce(p_seconds, 0), 0),
          (res->>'n')::int, (res->>'good')::int, (res->>'n')::int - (res->>'good')::int, case when st.kind = 'practice' then 'test' else st.kind end,
          st.direction, res->'wrong', case when r.id is null then 'test' else 'task' end, tr.id, st.deck_ids);

  if r.id is not null then
    if review then
      -- writing needs the parent's points: wait for review
      update orbit.task_runs set status = 'submitted', submitted_at = now(), granted_minutes = earned, reject_note = note || ' · yazma puanı bekleniyor'
       where id = r.id and status in ('open', 'started', 'rejected');
      outcome := 'review';
    else
      outcome := orbit.settle_test_task(r.id, v_passed, earned, note || ' · ' || earned || ' dk', left_,
                   note || case when st.kind = 'practice' then ' · baraj %' || st.pass_pct else ' · gereken not ' || st.pass_grade end);
    end if;
  end if;
  return jsonb_build_object('correct', good, 'questions', q, 'pct', round(pct), 'earned', earned, 'passed', v_passed, 'max', mx,
    'mode', st.reward_mode, 'pass_pct', st.pass_pct, 'attempts_left', left_, 'outcome', outcome, 'wrong', res->'wrong',
    'kind', st.kind, 'score', v_score, 'max_score', maxs, 'grade', v_grade, 'sections', secs, 'needs_review', review, 'pass_grade', st.pass_grade);
end $$;

-- parent: points for the writing part → final score, grade, reward
create or replace function orbit.parent_review_test(p_test_run uuid, p_points numeric, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare fam uuid := orbit.parent_family(); tr orbit.test_runs; st orbit.study_tests; r orbit.task_runs; t orbit.tasks;
  wmax numeric := 0; wauto numeric := 0; v_score numeric; pct numeric; v_grade int; mx int; earned int; v_passed boolean; outcome text := 'none'; note text; it jsonb; a jsonb; f numeric;
begin
  if fam is null then raise exception 'not_allowed'; end if;
  select * into tr from orbit.test_runs where id = p_test_run and family_id = fam for update;
  if tr.id is null then raise exception 'not_allowed'; end if;
  select * into st from orbit.study_tests where id = tr.test_id;
  select * into r from orbit.task_runs where id = tr.task_run_id;
  select * into t from orbit.tasks where id = r.task_id;
  for it in select * from jsonb_array_elements(tr.items) where value->>'method' = 'writing' loop
    wmax := wmax + (it->>'points')::numeric;
    select e into a from jsonb_array_elements(coalesce(tr.answers, '[]'::jsonb)) e where (e->>'i')::int = (it->>'i')::int limit 1;
    f := least(greatest(coalesce((a->>'score')::numeric, 0), 0), 1);
    wauto := wauto + f * (it->>'points')::numeric;
  end loop;
  v_score := round(coalesce(tr.score, 0) - wauto + least(greatest(coalesce(p_points, 0), 0), wmax), 1);
  pct := case when coalesce(tr.max_score, 0) > 0 then v_score * 100 / tr.max_score else 0 end;
  v_grade := orbit.grade_for(pct, st.grade_scale);
  mx := greatest(coalesce(t.reward_minutes, st.reward_minutes, 0), 0);
  earned := orbit.school_minutes(st, mx, pct, v_grade);
  v_passed := case when st.reward_mode = 'bar' then v_grade <= coalesce(st.pass_grade, 3) else true end;
  update orbit.test_runs set score = v_score, grade = v_grade, earned_minutes = earned, passed = v_passed, needs_review = false, review_points = p_points
   where id = tr.id;
  note := st.name || ': ' || v_score || '/' || tr.max_score || ' puan · not ' || v_grade || coalesce(' · ' || nullif(trim(p_note), ''), '');
  if r.id is not null then
    update orbit.task_runs set status = 'started' where id = r.id and status = 'submitted';
    outcome := orbit.settle_test_task(r.id, v_passed, earned, note || ' · ' || earned || ' dk', 0, note || ' · gereken not ' || st.pass_grade);
  end if;
  return jsonb_build_object('score', v_score, 'grade', v_grade, 'earned', earned, 'outcome', outcome);
end $$;
grant execute on function orbit.parent_review_test(uuid, numeric, text) to authenticated;
