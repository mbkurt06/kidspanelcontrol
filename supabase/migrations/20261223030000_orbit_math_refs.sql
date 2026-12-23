-- Matematik soruları: kitap kaynağı yapılandırılmış olarak data.ref içinde
--   {"book":"LS7","page":10,"kind":"Nr","nr":"5","part":"c"}  (Kurztest/Klassenarbeit: book='Kurztest 1', kind='Aufgabe', sub)
-- Test bölümlerinde "refs" filtresi: [{"page":10,"nr":"5"}, {"page":12,"nr":"3","part":"c"}, {"page":29,"kind":"Training"}]
-- Boş alan = o alanda filtre yok (ör. sadece page → o sayfanın tüm soruları).

create index if not exists study_items_ref_page_idx on orbit.study_items (((data->'ref'->>'page')::int)) where data ? 'ref';

create or replace function orbit.item_ref_match(p_data jsonb, p_refs jsonb)
 returns boolean language sql immutable set search_path to ''
as $function$
  select coalesce(jsonb_typeof(p_refs), '') <> 'array' or exists (
    select 1 from jsonb_array_elements(p_refs) r
     where (r->>'page' is null or (p_data->'ref'->>'page')::int = (r->>'page')::int)
       and (r->>'book' is null or p_data->'ref'->>'book' = r->>'book')
       and (r->>'kind' is null or p_data->'ref'->>'kind' = r->>'kind')
       and (r->>'nr' is null or p_data->'ref'->>'nr' = r->>'nr')
       and (r->>'part' is null or p_data->'ref'->>'part' = r->>'part')
       and (r->>'sub' is null or p_data->'ref'->>'sub' = r->>'sub'))
$function$;

create or replace function pg_temp.rep(src text, old text, new text) returns text language plpgsql as $f$
begin
  if position(old in src) = 0 then raise exception 'patch target not found: %', left(old, 80); end if;
  return replace(src, old, new);
end $f$;

do $$
declare src text;
begin
  src := pg_get_functiondef('orbit.school_pick'::regproc);
  src := pg_temp.rep(src, 'or (sec->>''type'' = ''any'' and (cardinality(v_types) = 0 or it.type = any (v_types))))',
                          'or (sec->>''type'' = ''any'' and (cardinality(v_types) = 0 or it.type = any (v_types))))
           and orbit.item_ref_match(it.data, sec->''refs'')');
  execute src;
end $$;
