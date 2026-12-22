-- Görev kartı için okul testi bilgisi: tür, süre sınırı, soru sayısı (bölümlerden), son puan / not
create or replace function orbit.task_test_info(p_run uuid)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select case when st.id is null then null else jsonb_build_object(
    'id', st.id, 'name', st.name, 'subject', st.subject, 'methods', st.methods, 'direction', st.direction,
    'reward_mode', st.reward_mode, 'pass_pct', st.pass_pct, 'attempts', st.attempts,
    'max_minutes', coalesce(t.reward_minutes, st.reward_minutes),
    'kind', coalesce(st.kind, 'practice'), 'time_limit_min', st.time_limit_min, 'pass_grade', st.pass_grade,
    'max_score', case when coalesce(st.kind, 'practice') = 'practice' then null
                      else (select coalesce(sum(greatest(coalesce((s->>'points')::numeric, 0), 0)), 0) from jsonb_array_elements(coalesce(st.sections, '[]'::jsonb)) s) end,
    'questions', case when coalesce(st.kind, 'practice') = 'practice'
                      then (select coalesce(sum(greatest((value#>>'{}')::int, 0)), 0) from jsonb_each(st.methods))
                      else (select coalesce(sum(greatest(coalesce((s->>'count')::int, 0), 0)), 0) from jsonb_array_elements(coalesce(st.sections, '[]'::jsonb)) s) end,
    'used', (select count(*) from orbit.test_runs x where x.task_run_id = r.id and x.status = 'done'),
    'pending', (select x.id from orbit.test_runs x where x.task_run_id = r.id and x.status = 'started' order by x.started_at desc limit 1),
    'last', (select jsonb_build_object('correct', x.correct, 'questions', x.questions, 'earned', x.earned_minutes, 'passed', x.passed, 'at', x.finished_at,
                                       'score', x.score, 'max_score', x.max_score, 'grade', x.grade, 'needs_review', x.needs_review)
               from orbit.test_runs x where x.task_run_id = r.id and x.status = 'done' order by x.finished_at desc limit 1)) end
    from orbit.task_runs r join orbit.tasks t on t.id = r.task_id
    left join orbit.study_tests st on st.id = t.test_id
   where r.id = p_run
$function$;
