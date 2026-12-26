import { useCallback, useEffect, useMemo, useState } from "react";
import { LocksBanner } from "../components/LocksBanner";
import { GateRules, gatePick } from "../components/GateRules";
import { createPortal } from "react-dom";
import { PageRange, inPages, type Pages } from "../components/PageRange";
import { Link, useSearchParams } from "react-router-dom";
import { useFamily } from "../lib/family";
import { errorText, supabase } from "../lib/supabase";
import { ChildChips } from "../components/ChildChips";
import { MinuteStepper } from "../components/MinuteStepper";
import { ExitLimit, PickMix, pickOf } from "../components/PickMix";
import { Info } from "../components/Info";
import { Icon } from "../components/Icon";
import { ReportsBanner } from "../components/ReportsBanner";
import { useBackClose } from "../lib/useBackClose";
import { copyQuestion, MathPara, MathSolution, MathText } from "../components/MathText";

type Deck = { id: string; name: string; book: string | null; unit_no: number | null; section_no: number | null };
type ItemRow = { id: string; deck_id: string; type: string; page?: string | null };
type Item = { id: string; deck_id: string; type: string; data: Record<string, unknown>; sort: number | null };
type Sec = { type: string; count: number; points: number; title: string; all?: boolean; types?: string[] };
type MTest = {
  id: string; family_id: string; name: string; subject: string; deck_ids: string[]; mix: Record<string, unknown> | null; methods: Record<string, number>;
  reward_minutes: number; reward_mode: "per" | "bar" | "grade"; pass_pct: number; attempts: number; kind: string; sections: Sec[] | null;
  time_limit_min: number | null; grade_scale: { min: number; grade: number }[] | null; reward_by_grade: Record<string, number> | null; pass_grade: number | null;
};
type TRun = {
  id: string; child_id: string; test_id: string; attempt: number; questions: number; correct: number; earned_minutes: number | null; passed: boolean | null;
  seconds: number | null; started_at: string | null; finished_at: string | null; status: string; score?: number | null; max_score?: number | null; grade?: number | null;
  section_scores?: Record<string, { score: number; max: number }> | null; needs_review?: boolean | null; review_points?: number | null;
  items?: { i: number; sec: number; method: string; points: number; data?: Record<string, unknown> }[] | null; answers?: { i?: number; given?: string | null; score?: number; correct?: boolean }[] | null;
};
type Sess = { child_id: string; day: string; cards: number; known: number; seconds: number; source?: string; deck_ids?: string[] | null; started_at?: string };

const BOOK = "Lambacher Schweizer 7";
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII"];
const UNIT_TITLE: Record<number, string> = {
  1: "Zahlterme – Terme mit einer Variablen", 2: "Geometrische Figuren konstruieren", 3: "Lineare Funktionen", 4: "Lineare Gleichungen",
  5: "Geometrische Sätze", 6: "Prozent- und Zinsrechnung", 7: "Daten auswerten",
};
const TYPE: Record<string, string> = { num: "🔢 Hesapla", term: "✏️ Terim", mc: "✅ Seçmeli", multi: "☑️ Birden fazla", error: "🔍 Hatayı bul", open: "📝 Çözüm yolu" };
const SEC_TYPE: Record<string, string> = { any: "Karışık (tüm türler)", ...TYPE };
const KIND: Record<string, string> = { practice: "📝 Alıştırma testi", school_test: "🏫 Okul testi", school_exam: "🎓 Okul sınavı" };
const MODE: Record<string, string> = { mc: "✅ Çoktan seçmeli", write: "✏️ Yazarak", mixed: "🔀 Karışık" };
const DEF_SCALE = [{ min: 87.5, grade: 1 }, { min: 75, grade: 2 }, { min: 62.5, grade: 3 }, { min: 50, grade: 4 }, { min: 25, grade: 5 }, { min: 0, grade: 6 }];
const TEMPLATES: Record<string, { sections: Sec[]; time: number }> = {
  school_test: { time: 20, sections: [
    { type: "error", count: 1, points: 1, title: "Fehler finden" }, { type: "multi", count: 2, points: 2, title: "Gleichwertige Terme" },
    { type: "term", count: 4, points: 4, title: "Vereinfache" }, { type: "num", count: 3, points: 3, title: "Berechne" }] },
  school_exam: { time: 45, sections: [
    { type: "num", count: 4, points: 4, title: "Berechne (Rechenregeln)" }, { type: "mc", count: 4, points: 4, title: "Geschickt rechnen / Rechengesetze" },
    { type: "num", count: 3, points: 3, title: "Textaufgabe" }, { type: "term", count: 9, points: 9, title: "Vereinfache" },
    { type: "multi", count: 2, points: 4, title: "Terme zuordnen" }, { type: "error", count: 2, points: 3, title: "Fehler finden" },
    { type: "open", count: 2, points: 5, title: "Begründe" }] },
};
const n1 = (x: number | null | undefined) => (Math.round((Number(x) || 0) * 10) / 10).toString();

export default function MathPage() {
  const fam = useFamily();
  const [params, setParams] = useSearchParams();
  const tab0 = params.get("tab");
  const tab = (tab0 === "tests" || tab0 === "topics" ? tab0 : "topics") as "report" | "tests" | "topics";
  const setTab = (t: string) => setParams((p) => { p.set("tab", t); return p; }, { replace: true });
  const [decks, setDecks] = useState<Deck[]>([]);
  const [rows, setRows] = useState<ItemRow[]>([]);
  const [tests, setTests] = useState<MTest[]>([]);
  const [runs, setRuns] = useState<TRun[]>([]);
  const [sess, setSess] = useState<Sess[]>([]);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState<MTest | null>(null);
  const [review, setReview] = useState<TRun | null>(null);
  const [openDeck, setOpenDeck] = useState<Deck | null>(null);
  const [openUnits, setOpenUnits] = useState<number[]>(() => { try { return JSON.parse(localStorage.getItem("orbit.math.units") ?? "[]"); } catch { return []; } });
  const toggleUnit = (u: number) => setOpenUnits((x) => {
    const v = x.includes(u) ? x.filter((y) => y !== u) : [...x, u];
    try { localStorage.setItem("orbit.math.units", JSON.stringify(v)); } catch { /* yok */ }
    return v;
  });
  const [period, setPeriod] = useState<"7" | "30" | "all">("30");

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
    const [d, it, st, ss] = await Promise.all([
      supabase.from("vocab_decks").select("id,name,book,unit_no,section_no").eq("subject", "math").is("deleted_at", null).order("unit_no").order("section_no"),
      supabase.from("study_items").select("id,deck_id,type,page:data->ref->>page").is("deleted_at", null).in("type", Object.keys(TYPE)).range(0, 19999),
      supabase.from("study_tests").select("*").eq("subject", "math").is("deleted_at", null).order("created_at", { ascending: false }),
      supabase.from("vocab_sessions").select("child_id,day,cards,known,seconds,source,deck_ids,started_at").eq("subject", "math").gte("day", since).order("started_at", { ascending: false }).range(0, 4999),
    ]);
    const e = d.error || it.error || st.error || ss.error;
    if (e) return setErr(errorText(e));
    setDecks((d.data ?? []) as Deck[]);
    setRows((it.data ?? []) as ItemRow[]);
    const ts = (st.data ?? []) as MTest[];
    setTests(ts);
    setSess((ss.data ?? []) as Sess[]);
    if (ts.length) {
      const r = await supabase.from("test_runs").select("*").in("test_id", ts.map((x) => x.id)).order("started_at", { ascending: false }).range(0, 999);
      if (r.error) return setErr(errorText(r.error));
      setRuns((r.data ?? []) as TRun[]);
    } else setRuns([]);
  }, []);
  useEffect(() => { load(); }, [load]);

  const countOf = useMemo(() => {
    const m: Record<string, number> = {};
    for (const r of rows) m[r.deck_id] = (m[r.deck_id] ?? 0) + 1;
    return m;
  }, [rows]);
  const units = useMemo(() => {
    const m = new Map<number, Deck[]>();
    for (const d of decks) { const u = d.unit_no ?? 0; m.set(u, [...(m.get(u) ?? []), d]); }
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [decks]);
  const deckName = (id: string) => decks.find((d) => d.id === id)?.name ?? "";
  const testName = (id: string) => tests.find((t) => t.id === id)?.name ?? "Test";
  const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("tr-TR", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
  const from = period === "all" ? "0000" : new Date(Date.now() - (Number(period) - 1) * 864e5).toISOString().slice(0, 10);

  async function deleteTest(t: MTest) {
    if (!confirm(`"${t.name}" silinsin mi?`)) return;
    const { error } = await supabase.from("study_tests").update({ deleted_at: new Date().toISOString() }).eq("id", t.id);
    if (error) return setErr(errorText(error));
    load();
  }

  return (
    <div className="stack">
      <header className="page-head"><Link to="/lessons" className="icon-btn" aria-label="Geri"><Icon name="back" /></Link><h1>➗ Matematik</h1><span /></header>
      <div className="seg-tabs">
        <button className={tab === "topics" ? "on" : ""} onClick={() => setTab("topics")}>Konular</button>
        <button className={tab === "tests" ? "on" : ""} onClick={() => setTab("tests")}>Testler</button>
      </div>
      <ReportsBanner subject="math" />
      <LocksBanner subject="math" />
      {err && <p className="error">{err}</p>}

      {tab === "report" && <>
        <ChildChips />
        <div className="report-seg" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
          {([["7", "7 gün"], ["30", "30 gün"], ["all", "Hepsi"]] as const).map(([k, l]) => (
            <button key={k} className={period === k ? "on" : ""} onClick={() => setPeriod(k)}>{l}</button>
          ))}
        </div>
        {fam.visibleChildren.map((ch) => {
          const ss = sess.filter((s) => s.child_id === ch.id && s.day >= from);
          const tr = runs.filter((r) => r.child_id === ch.id && (r.finished_at ?? r.started_at ?? "").slice(0, 10) >= from);
          const q = ss.reduce((a, s) => a + s.cards, 0), ok = ss.reduce((a, s) => a + s.known, 0), min = Math.round(ss.reduce((a, s) => a + s.seconds, 0) / 60);
          const byDeck = new Map<string, { q: number; ok: number; n: number }>();
          for (const s of ss.filter((x) => x.source !== "task" && x.source !== "test")) for (const id of s.deck_ids ?? []) {
            const v = byDeck.get(id) ?? { q: 0, ok: 0, n: 0 };
            v.q += s.cards / Math.max(1, (s.deck_ids ?? []).length); v.ok += s.known / Math.max(1, (s.deck_ids ?? []).length); v.n += 1;
            byDeck.set(id, v);
          }
          return (
            <section className="card stack" key={ch.id}>
              <h2><span className="dot" style={{ background: ch.color }} /> {ch.name}</h2>
              <div className="report-stats">
                <div><b>{min} dk</b><span>çalıştı</span></div>
                <div><b>{q}</b><span>soru</span></div>
                <div><b>%{q ? Math.round((ok * 100) / q) : 0}</b><span>doğru</span></div>
              </div>
              {byDeck.size > 0 && <div>
                <b className="small">Konulara göre (kendi çalışması)</b>
                {[...byDeck.entries()].sort((a, b) => deckName(a[0]).localeCompare(deckName(b[0]))).map(([id, v]) => {
                  const pct = v.q ? Math.round((v.ok * 100) / v.q) : 0;
                  return (
                    <div key={id} className="unit-line">
                      <span className="grow small">{deckName(id)}</span>
                      <span className="unit-bar"><i style={{ width: `${pct}%`, background: pct >= 75 ? "var(--good)" : pct >= 50 ? "var(--warn)" : "var(--bad)" }} /></span>
                      <span className="tiny muted">%{pct} · {Math.round(v.q)} soru</span>
                    </div>
                  );
                })}
              </div>}
              {tr.length > 0 && <div>
                <b className="small">📝 Testler</b>
                <ul className="plain-list small">
                  {tr.map((r) => (
                    <li key={r.id}>
                      {fmt(r.finished_at ?? r.started_at)} · <b>{testName(r.test_id)}</b>{r.attempt > 1 ? ` (${r.attempt}. deneme)` : ""} ·{" "}
                      {r.status === "started" ? <span className="muted">başladı, bitmedi</span> : r.max_score != null ? <>
                        <b>{n1(r.score)}/{n1(r.max_score)} puan</b>{r.grade ? <> · <b>not {r.grade}</b></> : null} · {r.needs_review
                          ? <button className="btn small primary" onClick={() => setReview(r)}>📝 Çözümleri puanla</button>
                          : <span className="good-text">+{r.earned_minutes ?? 0} dk</span>}
                        {r.seconds ? ` · ${Math.round(r.seconds / 60)} dk sürdü` : ""}
                        {r.section_scores && <><br /><span className="muted tiny">{Object.entries(r.section_scores).map(([k, v]) => `${String.fromCharCode(65 + Number(k))} · ${tests.find((x) => x.id === r.test_id)?.sections?.[Number(k)]?.title ?? ""} ${n1(v.score)}/${n1(v.max)}`).join(" · ")}</span></>}
                      </> : <>
                        {r.correct}/{r.questions} (%{Math.round((r.correct * 100) / Math.max(1, r.questions))}) · {r.passed ? <span className="good-text">+{r.earned_minutes ?? 0} dk</span> : <span className="danger-text">geçemedi</span>}
                      </>}
                      {r.status === "done" && <> <button className="btn ghost small" onClick={() => setReview(r)}>Cevaplar</button></>}
                    </li>
                  ))}
                </ul>
              </div>}
              {!ss.length && !tr.length && <p className="muted small">Bu dönemde matematik çalışması yok.</p>}
            </section>
          );
        })}
      </>}

      {review && <ReviewSheet run={review} test={tests.find((x) => x.id === review.test_id)} child={fam.children.find((c) => c.id === review.child_id)?.name ?? ""} onClose={() => setReview(null)} onDone={() => { setReview(null); load(); }} onErr={setErr} />}

      {tab === "tests" && <>
        <section className="card stack">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <h2>Testler</h2>
            <button className="btn primary" onClick={() => setEdit(newTest(fam.family?.id ?? "", null))}>+ Test oluştur</button>
          </div>
          <p className="muted small">Oluşturduğun testi görev eklerken "Görev türü: 📝 Ders · test" → Ders: Matematik seçip adından seçersin. Her denemede sorular yeniden seçilir.</p>
          {!tests.length && <p className="muted">Henüz matematik testi yok.</p>}
          {tests.map((t) => {
            const secs = t.sections ?? [];
            const all = secs.some((x) => x.all);
            const total = secs.reduce((a, x) => a + (Number(x.count) || 0), 0);
            const pts = secs.reduce((a, x) => a + (Number(x.points) || 0), 0);
            const used = runs.filter((r) => r.test_id === t.id && r.status === "done").length;
            return (
              <div key={t.id} className="vocab-deck">
                <div className="vocab-deck-head" style={{ cursor: "default" }}>
                  <span className="grow">
                    <b>{t.kind === "school_exam" ? "🎓 " : t.kind === "school_test" ? "🏫 " : "📝 "}{t.name}</b>
                    <span className="muted small"> · {all ? "tüm sorular" : `${total} soru`}{t.kind !== "practice" ? ` · ${n1(pts)} puan` : ""}{t.time_limit_min ? ` · ⏱ ${t.time_limit_min} dk` : ""}{(() => { const p = t.mix?.pages as Pages; return p && (p.from != null || p.to != null) ? ` · S. ${p.from ?? "…"}–${p.to ?? "…"}` : ""; })()} · {MODE[String(t.mix?.answer_mode ?? "mc")]}</span>
                    <br />
                    <span className="muted tiny">
                      {t.deck_ids.length ? t.deck_ids.map(deckName).map((x) => x.split(" ")[0]).join(", ") : "Tüm konular"}
                      {" · "}{t.reward_mode === "grade" ? `nota göre (${Object.entries(t.reward_by_grade ?? {}).map(([g, m]) => `${g}→${m}`).join(", ")} dk)` : t.reward_mode === "bar" ? (t.kind === "practice" ? `baraj %${t.pass_pct} → ${t.reward_minutes} dk` : `not ${t.pass_grade ?? 3} ve üstü → ${t.reward_minutes} dk`) : `oranında (en fazla ${t.reward_minutes} dk)`} · {t.attempts} hak
                      {used ? ` · ${used} kez yapıldı` : ""}
                    </span>
                  </span>
                  <button className="btn ghost small" onClick={() => setEdit({ ...t, sections: (t.sections ?? []).map((x) => ({ ...x })) })}>Düzenle</button>
                  <button className="btn ghost small danger-text" onClick={() => deleteTest(t)}>Sil</button>
                </div>
              </div>
            );
          })}
        </section>
        {edit && <TestEditor t={edit} units={units} countOf={countOf} rows={rows} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} onErr={setErr} />}
      </>}

      {tab === "topics" && <section className="card stack">
        <h2>Konular · {BOOK}</h2>
        <p className="muted small">Kitaptaki örnekler, alıştırmalar, "Teste dich!", Training ve Test soruları. Konuya dokunup soruları görebilirsin.</p>
        {!decks.length && <p className="muted">Henüz konu yok.</p>}
        {units.map(([u, list]) => (
          <div key={u} className="stack" style={{ gap: 4 }}>
            <button className="vocab-deck-head" style={{ textAlign: "left" }} aria-expanded={openUnits.includes(u)} onClick={() => toggleUnit(u)}>
              <span className="grow"><b>{ROMAN[u] ?? u} · {UNIT_TITLE[u] ?? ""}</b><br /><span className="muted tiny">{list.length} konu · {list.reduce((a, d) => a + (countOf[d.id] ?? 0), 0)} soru</span></span>
              <span className="muted" style={{ display: "inline-block", transition: "transform .15s", transform: openUnits.includes(u) ? "rotate(90deg)" : "none" }}>▶</span>
            </button>
            {openUnits.includes(u) && list.map((d) => {
              const types = rows.filter((r) => r.deck_id === d.id).reduce<Record<string, number>>((m, r) => ({ ...m, [r.type]: (m[r.type] ?? 0) + 1 }), {});
              return (
                <button key={d.id} className="vocab-deck-head" style={{ textAlign: "left", marginLeft: 16 }} onClick={() => setOpenDeck(d)}>
                  <span className="grow"><b>{d.name}</b><br /><span className="muted tiny">{countOf[d.id] ?? 0} soru · {Object.entries(types).map(([k, n]) => `${TYPE[k] ?? k} ${n}`).join(" · ")}</span></span>
                  <span className="muted">›</span>
                </button>
              );
            })}
          </div>
        ))}
      </section>}
      {openDeck && <TopicSheet deck={openDeck} onClose={() => setOpenDeck(null)} onErr={setErr} onChange={load} />}
    </div>
  );
}

function newTest(familyId: string, kind: string | null): MTest {
  const base: MTest = {
    id: "", family_id: familyId, name: "", subject: "math", deck_ids: [], mix: { answer_mode: "mc" }, methods: {}, reward_minutes: 20, reward_mode: "per", pass_pct: 80, attempts: 1,
    kind: kind ?? "", sections: [{ type: "any", count: 15, points: 15, title: "Sorular", all: false, types: [] }], time_limit_min: null, grade_scale: null, reward_by_grade: null, pass_grade: 3,
  };
  if (kind === "school_test" || kind === "school_exam") {
    const tp = TEMPLATES[kind];
    return { ...base, kind, sections: tp.sections.map((x) => ({ ...x })), time_limit_min: tp.time, grade_scale: DEF_SCALE, reward_mode: "grade",
      reward_by_grade: kind === "school_exam" ? { "1": 45, "2": 35, "3": 25, "4": 15, "5": 0, "6": 0 } : { "1": 25, "2": 20, "3": 15, "4": 10, "5": 0, "6": 0 }, reward_minutes: kind === "school_exam" ? 45 : 25 };
  }
  return base;
}

function TestEditor(props: { t: MTest; units: [number, Deck[]][]; countOf: Record<string, number>; rows: ItemRow[]; onClose: () => void; onSaved: () => void; onErr: (e: string) => void }) {
  useBackClose(props.onClose);
  const [t, setT] = useState<MTest>(props.t);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof MTest>(k: K, v: MTest[K]) => setT((x) => ({ ...x, [k]: v }));
  const kind = t.kind || "";
  const school = kind === "school_test" || kind === "school_exam";
  const secs = t.sections ?? [];
  const scale = t.grade_scale?.length ? t.grade_scale : DEF_SCALE;
  const mode = String(t.mix?.answer_mode ?? "mc");
  const pick = pickOf(t.mix);
  const chosen = new Set(t.deck_ids);
  const pagesSel = (t.mix?.pages ?? null) as Pages;
  const deckRows = props.rows.filter((r) => !t.deck_ids.length || chosen.has(r.deck_id));
  const pool = deckRows.filter((r) => inPages(r.page, pagesSel));
  const poolBy = (type: string, types?: string[]) => pool.filter((r) => (type === "any" ? !types?.length || types.includes(r.type) : r.type === type)).length;
  const prac = secs[0] ?? { type: "any", count: 15, points: 15, title: "Sorular", all: false, types: [] };
  const total = school ? secs.reduce((a, x) => a + (Number(x.count) || 0), 0) : prac.all ? poolBy("any", prac.types) : Number(prac.count) || 0;
  const points = secs.reduce((a, x) => a + (Number(x.points) || 0), 0);

  function chooseKind(k: string) {
    const fresh = newTest(t.family_id, k);
    setT((x) => ({ ...fresh, id: x.id, name: x.name, deck_ids: x.deck_ids, attempts: x.attempts, mix: x.mix }));
  }
  function setSec(i: number, patch: Partial<Sec>) { setT((x) => ({ ...x, sections: (x.sections ?? []).map((y, j) => (j === i ? { ...y, ...patch } : y)) })); }
  function setPrac(patch: Partial<Sec>) { setT((x) => ({ ...x, sections: [{ ...prac, ...patch }] })); }
  function toggleDeck(id: string) { set("deck_ids", chosen.has(id) ? t.deck_ids.filter((x) => x !== id) : [...t.deck_ids, id]); }
  function toggleUnit(list: Deck[]) {
    const all = list.every((d) => chosen.has(d.id));
    set("deck_ids", all ? t.deck_ids.filter((x) => !list.some((d) => d.id === x)) : [...new Set([...t.deck_ids, ...list.map((d) => d.id)])]);
  }
  function setScale(grade: number, min: number) { setT((x) => ({ ...x, grade_scale: (x.grade_scale?.length ? x.grade_scale : DEF_SCALE).map((e) => (e.grade === grade ? { ...e, min } : e)) })); }

  async function save() {
    if (!t.name.trim()) return props.onErr("Test adı yaz.");
    if (!kind) return props.onErr("Test türünü seç.");
    if (!pool.length) return props.onErr(pagesSel ? "Bu sayfa aralığında soru yok." : "Seçilen konularda soru yok.");
    if (total < 1) return props.onErr("En az bir soru olmalı.");
    setBusy(true);
    const sections = school
      ? secs.filter((x) => Number(x.count) > 0 || x.all).map((x) => ({ type: x.type, count: Number(x.count) || 0, points: Number(x.points) || Number(x.count) || 1, title: x.title.trim() || SEC_TYPE[x.type], ...(x.all ? { all: true } : {}), ...(x.types?.length ? { types: x.types } : {}) }))
      : [{ type: "any", count: prac.all ? 0 : Number(prac.count) || 10, points: prac.all ? 0 : Number(prac.count) || 10, title: "Sorular", ...(prac.all ? { all: true } : {}),
          // alıştırmada çözüm yolu (ebeveyn puanlar) varsayılan olarak yok
          types: prac.types?.length ? prac.types : Object.keys(TYPE).filter((k) => k !== "open") }];
    const row: Record<string, unknown> = {
      family_id: t.family_id, name: t.name.trim(), subject: "math", deck_ids: t.deck_ids, source: "all", mix: { answer_mode: mode, pick, max_exits: Number(t.mix?.max_exits ?? 3), progressive: t.mix?.progressive === true, ...(pagesSel ? { pages: pagesSel } : {}), ...gatePick(t.mix) }, methods: {}, direction: "mixed",
      reward_minutes: Math.max(1, Math.min(600, Number(t.reward_minutes) || 1)), reward_mode: t.reward_mode, pass_pct: Math.max(1, Math.min(100, Number(t.pass_pct) || 80)),
      attempts: Math.max(1, Math.min(10, Number(t.attempts) || 1)), kind, sections,
      time_limit_min: school ? Number(t.time_limit_min) || null : null, grade_scale: school ? scale : null, pass_grade: Number(t.pass_grade) || 3,
      reward_by_grade: t.reward_mode === "grade" ? t.reward_by_grade ?? {} : null,
    };
    const { error } = t.id ? await supabase.from("study_tests").update(row).eq("id", t.id) : await supabase.from("study_tests").insert(row);
    setBusy(false);
    if (error) return props.onErr(errorText(error));
    props.onSaved();
  }

  const typeChips = (types: string[] | undefined, onChange: (v: string[]) => void) => (
    <div className="chips">
      {Object.entries(TYPE).map(([k, l]) => {
        const on = !types?.length || types.includes(k);
        return <button key={k} type="button" className={`chip-btn ${types?.length && types.includes(k) ? "on" : ""}`} onClick={() => {
          const cur = types?.length ? types : [];
          onChange(cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]);
        }} aria-pressed={on}>{l} <span className="tiny muted">{pool.filter((r) => r.type === k).length}</span></button>;
      })}
    </div>
  );

  return createPortal(
    <div className="sheet-backdrop" onClick={props.onClose}>
      <div className="sheet stack" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "92vh", overflowY: "auto" }}>
        <h2>{t.id ? "Testi düzenle" : "Matematik testi oluştur"}</h2>
        <label className="field"><span>Test adı</span><input value={t.name} onChange={(e) => set("name", e.target.value)} placeholder="I.5–I.7 Terme Kurztest" /></label>
        <div className="field"><span>Test türü</span>
          <div className="chips">{Object.entries(KIND).map(([k, l]) => <button key={k} type="button" className={`chip-btn ${kind === k ? "on" : ""}`} onClick={() => chooseKind(k)}>{l}</button>)}</div>
          <span className="muted tiny">{kind === "practice" ? "Seçtiğin konulardan sorular; doğru başına süre ya da baraj." : kind === "school_test" ? "Kurztest gibi: ~20 dk, bölümler ve puanlar, sonunda 1–6 not." : kind === "school_exam" ? "Klassenarbeit gibi: ~45 dk, 32 puan, 1–6 not. 📝 Çözüm yolu sorularını sen puanlarsın." : "Önce türü seç."}</span>
        </div>
        {!kind ? null : <>
          <div className="field"><span>1 · Üniteler ve konular <Info>Ünite adına dokunursan tüm konuları seçilir. Hiç seçmezsen tüm konular kullanılır.</Info></span>
            {props.units.map(([u, list]) => (
              <div key={u} className="stack" style={{ gap: 4 }}>
                <button type="button" className={`chip-btn ${list.every((d) => chosen.has(d.id)) ? "on" : ""}`} style={{ alignSelf: "flex-start" }} onClick={() => toggleUnit(list)}>{ROMAN[u]} {UNIT_TITLE[u] ?? ""}</button>
                <div className="chips">{list.map((d) => <button key={d.id} type="button" className={`chip-btn ${chosen.has(d.id) ? "on" : ""}`} onClick={() => toggleDeck(d.id)}>{d.name} <span className="tiny muted">{props.countOf[d.id] ?? 0}</span></button>)}</div>
              </div>
            ))}
            <span className="muted tiny">{t.deck_ids.length ? `${t.deck_ids.length} konu seçili` : "Tüm konular"} · havuzda {pool.length} soru</span>
          </div>
          <PageRange value={pagesSel} onChange={(v) => set("mix", { ...(t.mix ?? {}), pages: v })} pages={[...new Set(deckRows.map((r) => Number(r.page)).filter((n) => Number.isFinite(n) && n > 0))]} />

          {!school && <div className="field"><span>2 · Sorular</span>
            <div className="chips">
              <button type="button" className={`chip-btn ${prac.all ? "on" : ""}`} onClick={() => setPrac({ all: true })}>Tüm sorular ({poolBy("any", prac.types)})</button>
              <button type="button" className={`chip-btn ${!prac.all ? "on" : ""}`} onClick={() => setPrac({ all: false })}>Belirli sayıda</button>
            </div>
            {!prac.all && <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <span className="small">Soru sayısı (her denemede rastgele)</span>
              <MinuteStepper value={Number(prac.count) || 10} onChange={(v) => setPrac({ count: v, points: v })} min={1} max={200} unit="soru" label="Soru sayısı" />
            </div>}
            <span className="muted tiny">Soru türleri (hiçbiri seçili değilse hepsi):</span>
            {typeChips(prac.types, (v) => setPrac({ types: v }))}
          </div>}

          {school && <div className="field"><span>2 · Bölümler ve puanlar <Info>Her bölüm için soru türü, sayısı ve toplam puanı. Sorular seçili konulardan her denemede rastgele gelir.</Info></span>
            {secs.map((x, i) => (
              <div key={i} className="stack" style={{ gap: 4, borderBottom: "1px solid var(--line)", paddingBottom: 6 }}>
                <div className="row gap-xs" style={{ alignItems: "center" }}>
                  <b className="small">{String.fromCharCode(65 + i)}</b>
                  <input className="grow" value={x.title} onChange={(e) => setSec(i, { title: e.target.value })} placeholder={SEC_TYPE[x.type]} />
                  <select value={x.type} onChange={(e) => setSec(i, { type: e.target.value })}>{Object.entries(SEC_TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  <button type="button" className="btn ghost small danger-text" onClick={() => setT((y) => ({ ...y, sections: secs.filter((_, j) => j !== i) }))}>✕</button>
                </div>
                <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <MinuteStepper value={Number(x.count) || 0} onChange={(v) => setSec(i, { count: v })} min={0} max={60} unit="soru" label="Soru" />
                  <MinuteStepper value={Number(x.points) || 0} onChange={(v) => setSec(i, { points: v })} min={0} max={100} step={0.5} unit="puan" label="Puan" />
                </div>
                <span className={`tiny ${poolBy(x.type, x.types) < (Number(x.count) || 0) ? "danger-text" : "muted"}`}>Havuzda bu türden {poolBy(x.type, x.types)} soru</span>
              </div>
            ))}
            <div className="row gap-xs">
              <button type="button" className="btn ghost small" onClick={() => setT((y) => ({ ...y, sections: [...secs, { type: "num", count: 3, points: 3, title: "" }] }))}>+ Bölüm ekle</button>
              <button type="button" className="btn ghost small" onClick={() => setT((y) => ({ ...y, sections: TEMPLATES[kind].sections.map((z) => ({ ...z })) }))}>Örnek düzene dön</button>
            </div>
            <span className="muted tiny">Toplam {total} soru · {n1(points)} puan.</span>
          </div>}

          <PickMix value={pick} onChange={(v) => set("mix", { ...(t.mix ?? {}), pick: v })} />
          <label className="check"><input type="checkbox" checked={t.mix?.progressive === true} onChange={(e) => set("mix", { ...(t.mix ?? {}), progressive: e.target.checked })} /> 📈 Sıralı ilerle <span className="muted tiny">(seçilen bölümler/üniteler tek havuz; yeni sorular kitap sırasıyla gelir, çözdükçe sıradakiler eklenir)</span></label>
          <ExitLimit value={Number(t.mix?.max_exits ?? 3)} onChange={(v) => set("mix", { ...(t.mix ?? {}), max_exits: v })} />
          <GateRules mix={t.mix} onChange={(m) => set("mix", m)} />
          <div className="field"><span>3 · Cevap şekli <Info>Hesap ve terim sorularında: şıklardan seçer ya da cevabı kendisi yazar. Karışık: her denemede biri.</Info></span>
            <div className="chips">{Object.entries(MODE).map(([k, l]) => <button key={k} type="button" className={`chip-btn ${mode === k ? "on" : ""}`} onClick={() => set("mix", { ...(t.mix ?? {}), answer_mode: k })}>{l}</button>)}</div>
          </div>

          {school && <div className="field"><span>4 · Süre ve not ölçeği</span>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <span className="small">Süre sınırı (0 = yok)</span>
              <MinuteStepper value={Number(t.time_limit_min) || 0} onChange={(v) => set("time_limit_min", v)} min={0} max={120} step={5} unit="dk" label="Süre sınırı" />
            </div>
            {scale.filter((e) => e.grade < 6).map((e) => (
              <div key={e.grade} className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <span className="small">Not {e.grade} için en az</span>
                <MinuteStepper value={Number(e.min) || 0} onChange={(v) => setScale(e.grade, v)} min={0} max={100} step={0.5} unit="%" label={`Not ${e.grade}`} />
              </div>
            ))}
            <span className="muted tiny">Altı → 6. Örnek: {n1(points)} puanda not 3 için {n1((points * (scale.find((e) => e.grade === 3)?.min ?? 62.5)) / 100)} puan.</span>
          </div>}

          <div className="field"><span>{school ? "5" : "4"} · Ödül</span>
            <div className="chips">
              {school && <button type="button" className={`chip-btn ${t.reward_mode === "grade" ? "on" : ""}`} onClick={() => setT((x) => ({ ...x, reward_mode: "grade", reward_by_grade: x.reward_by_grade ?? { "1": 30, "2": 25, "3": 15, "4": 10, "5": 0, "6": 0 } }))}>Nota göre</button>}
              <button type="button" className={`chip-btn ${t.reward_mode === "bar" ? "on" : ""}`} onClick={() => set("reward_mode", "bar")}>{school ? "Gereken not" : "Barajı geçerse"}</button>
              <button type="button" className={`chip-btn ${t.reward_mode === "per" ? "on" : ""}`} onClick={() => set("reward_mode", "per")}>{school ? "Puan oranında" : "Doğru başına"}</button>
            </div>
            {t.reward_mode === "grade" ? [1, 2, 3, 4, 5, 6].map((g) => (
              <div key={g} className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <span className="small">Not {g}</span>
                <MinuteStepper value={Number(t.reward_by_grade?.[String(g)]) || 0} onChange={(v) => setT((x) => { const m = { ...(x.reward_by_grade ?? {}), [String(g)]: v }; return { ...x, reward_by_grade: m, reward_minutes: Math.max(1, ...Object.values(m).map(Number)) }; })} min={0} max={600} step={5} unit="dk" label={`Not ${g}`} />
              </div>
            )) : <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <span className="small">{t.reward_mode === "bar" ? "Geçerse kazanacağı süre" : "En fazla kazanacağı süre"}</span>
              <MinuteStepper value={Number(t.reward_minutes) || 1} onChange={(v) => set("reward_minutes", v)} min={1} max={600} unit="dk" label="Süre" />
            </div>}
            {t.reward_mode === "bar" && (school
              ? <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}><span className="small">En az not</span><MinuteStepper value={Number(t.pass_grade) || 3} onChange={(v) => set("pass_grade", v)} min={1} max={6} unit="" label="En az not" /></div>
              : <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}><span className="small">Baraj</span><MinuteStepper value={Number(t.pass_pct) || 80} onChange={(v) => set("pass_pct", v)} min={10} max={100} step={5} unit="%" label="Baraj" /></div>)}
          </div>

          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="small">Deneme hakkı</span>
            <MinuteStepper value={Number(t.attempts) || 1} onChange={(v) => set("attempts", v)} min={1} max={10} unit="kez" label="Deneme hakkı" />
          </div>
        </>}
        <div className="row gap-xs">
          <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Kaydediliyor…" : "Kaydet"}</button>
          <button className="btn ghost" onClick={props.onClose}>Vazgeç</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function answerText(type: string, d: Record<string, unknown>): string {
  const opts = (d.options as string[] | undefined) ?? [];
  if (type === "mc") return opts[Number(d.answer)] ?? "";
  if (type === "multi") return ((d.answer as number[] | undefined) ?? []).map((k) => `${String.fromCharCode(65 + k)}) ${opts[k] ?? ""}`).join("     ");
  if (type === "error") return Number(d.answer) < 0 ? "Hata yok" : `${Number(d.answer) + 1}. satır`;
  return String(d.answer ?? "");
}

function refLabel(d: Record<string, unknown>): string {
  const r = d.ref as Record<string, string | number> | undefined;
  if (!r) return String(d.src ?? "");
  const nr = String(r.nr ?? ""), p = String(r.part ?? ""), sub = r.sub ? ` (${r.sub})` : "", kind = String(r.kind ?? "");
  if (r.book === "LS7") return `S. ${r.page} · ${!nr && !p ? kind : `${kind === "Nr" ? "Nr. " : kind + " "}${nr}${p}${sub}`}`.trim();
  return `${r.book} · ${kind === "Aufgabe" ? `A${nr}${p}${sub}` : kind}`;
}

function SolLines({ sol }: { sol: string }) {
  return (
    <div className="stack" style={{ gap: 2, background: "var(--surface-2, rgba(127,127,127,.08))", borderRadius: 8, padding: "6px 8px" }}>
      <span className="tiny muted">Çözüm</span>
      <MathSolution sol={sol} />
    </div>
  );
}

function TopicSheet(props: { deck: Deck; onClose: () => void; onErr: (e: string) => void; onChange: () => void }) {
  useBackClose(props.onClose);
  const [items, setItems] = useState<Item[] | null>(null);
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState<{ id: string; r: string } | null>(null);
  const [flags, setFlags] = useState<Record<string, number>>({});
  useEffect(() => {
    supabase.from("study_items").select("id,deck_id,type,data,sort").eq("deck_id", props.deck.id).is("deleted_at", null).order("sort").then(({ data, error }) => {
      if (error) props.onErr(errorText(error)); else setItems((data ?? []) as Item[]);
    });
    supabase.from("item_reports").select("item_id").eq("deck_id", props.deck.id).eq("status", "open").then(({ data }) => {
      const m: Record<string, number> = {};
      for (const r of (data ?? []) as { item_id: string }[]) m[r.item_id] = (m[r.item_id] ?? 0) + 1;
      setFlags(m);
    });
  }, [props.deck.id]);
  async function remove(it: Item) {
    if (!confirm("Bu soru silinsin mi?")) return;
    const { error } = await supabase.from("study_items").update({ deleted_at: new Date().toISOString() }).eq("id", it.id);
    if (error) return props.onErr(errorText(error));
    setItems((x) => (x ?? []).filter((y) => y.id !== it.id)); props.onChange();
  }
  const list = (items ?? []).filter((it) => !q.trim() || (refLabel(it.data) + JSON.stringify(it.data)).toLowerCase().includes(q.toLowerCase()));
  return createPortal(
    <div className="sheet-backdrop" onClick={props.onClose}>
      <div className="sheet stack" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "92vh", overflowY: "auto" }}>
        <h2>{props.deck.name}</h2>
        <input placeholder="Ara (ör. S. 25, Nr. 4, Vereinfache)" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="row small" style={{ gap: 8, alignItems: "center" }}>
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Tüm çözümleri göster
        </label>
        {!items && <p className="muted">Yükleniyor…</p>}
        {list.map((it) => {
          const d = it.data as Record<string, string | string[] | number | number[]>;
          const isOpen = all || !!open[it.id];
          const opts = Array.isArray(d.options) ? (d.options as string[]) : Array.isArray(d.wrong) ? [answerText(it.type, d), ...(d.wrong as string[])] : [];
          if (it.type === "lern" || it.type === "adim") {
            // öğrenme yolu: kural kartı / adım adım örnek (testlere girmez)
            const steps = (Array.isArray(d.steps) ? d.steps : []) as unknown as ({ t?: string; m?: string } | string)[];
            return (
              <div key={it.id} className="stack" style={{ gap: 4, borderBottom: "1px solid var(--line)", paddingBottom: 8 }}>
                <span className="tiny muted">{it.type === "lern" ? "📖 Kural kartı (öğrenme yolu)" : "🪜 Adım adım örnek (öğrenme yolu)"}</span>
                {d.title ? <b>{String(d.title)}</b> : null}
                {d.q ? <b className="small">{String(d.q)}</b> : null}
                {String(d.text ?? "").split("\n").filter(Boolean).map((l, k) => <span key={k} className="small">{l.startsWith("- ") ? "• " + l.slice(2) : l}</span>)}
                {(Array.isArray(d.math) ? (d.math as string[]) : []).map((m, k) => <b key={"m" + k} className="small"><MathText text={m} /></b>)}
                {steps.map((st, k) => <span key={"s" + k} className="small">{k + 1}. {typeof st === "string" ? st : [st.t, st.m].filter(Boolean).join(" ")}</span>)}
                {d.answer ? <span className="small">→ <b className="good-text">{String(d.answer)}</b></span> : null}
                {d.tip ? <span className="tiny">💡 {String(d.tip)}</span> : null}
              </div>
            );
          }
          return (
            <div key={it.id} className="stack" style={{ gap: 4, borderBottom: "1px solid var(--line)", paddingBottom: 8 }}>
              <div onClick={() => setOpen((o) => ({ ...o, [it.id]: !o[it.id] }))} style={{ cursor: "pointer" }} className="stack">
                <span className="tiny muted">
                  <b>{refLabel(d)}</b> · {TYPE[it.type] ?? it.type}{d.tag === "teste" ? " · Teste dich!" : ""}
                  {flags[it.id] ? <span className="danger-text"> · ⚑ {flags[it.id]} bildirim</span> : null}
                  <span style={{ float: "right" }}>
                    <button type="button" className="tiny" style={{ marginRight: 8, padding: "2px 8px" }}
                      onClick={(e) => { e.stopPropagation(); copyQuestion(refLabel(d), d).then((r) => setCopied({ id: it.id, r })).catch(() => setCopied({ id: it.id, r: "err" })); }}>
                      📋 {copied?.id === it.id ? (copied.r === "both" ? "Soru + fotoğraf kopyalandı" : copied.r === "text" ? "Kopyalandı" : "Kopyalanamadı") : "Kopyala"}
                    </button>
                    {isOpen ? "▲" : "▼ çözüm"}
                  </span>
                </span>
                <MathPara className="small" text={String(d.q ?? "")} />
                {d.expr ? <b><MathText text={String(d.expr)} /></b> : null}
              </div>
              {typeof d.img === "string" && d.img.startsWith("data:image") ? <img src={d.img} alt="" style={{ maxWidth: isOpen ? "100%" : 220, background: "#fff", borderRadius: 8 }} /> : null}
              {isOpen && <>
                {Array.isArray(d.steps) ? <span className="small">{(d.steps as string[]).join("  |  ")}</span> : null}
                {opts.length > 0 && (() => {
                  const right = new Set<number>(Array.isArray(d.options) ? (it.type === "multi" ? ((d.answer as number[]) ?? []) : it.type === "mc" ? [Number(d.answer)] : []) : [0]);
                  return (
                    <div className="stack" style={{ gap: 4 }}>
                      <span className="tiny muted">Şıklar</span>
                      {opts.map((o, k) => (
                        <span key={k} className="small" style={{ border: `1px solid ${right.has(k) ? "var(--good, #2BB673)" : "var(--line)"}`, borderRadius: 8, padding: "4px 8px", alignSelf: "flex-start" }}>
                          <b className="muted">{String.fromCharCode(65 + k)})</b> <MathText text={o} /> {right.has(k) ? <span className="good-text">✓</span> : null}
                        </span>
                      ))}
                    </div>
                  );
                })()}
                {opts.length === 0 && <span className="small">Doğru cevap: <b className="good-text"><MathText text={answerText(it.type, d)} /></b></span>}
                {typeof d.sol === "string" && d.sol.trim() ? <SolLines sol={d.sol} /> : <span className="tiny muted">Çözüm yok</span>}
                <button className="btn ghost small danger-text" style={{ alignSelf: "flex-start" }} onClick={() => remove(it)}>Sil</button>
              </>}
            </div>
          );
        })}
        <button className="btn ghost" onClick={props.onClose}>Kapat</button>
      </div>
    </div>,
    document.body,
  );
}

/** Test cevapları; 📝 Çözüm yolu sorularını puanla */
function ReviewSheet(props: { run: TRun; test?: MTest; child: string; onClose: () => void; onDone: () => void; onErr: (e: string) => void }) {
  useBackClose(props.onClose);
  const items = props.run.items ?? [];
  const ans = (i: number) => (props.run.answers ?? []).find((a) => a.i === i);
  const open = items.filter((it) => it.method === "open" || it.method === "writing");
  const wmax = open.reduce((a, it) => a + (Number(it.points) || 0), 0);
  const [pts, setPts] = useState<number>(props.run.review_points ?? 0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const { error } = await supabase.rpc("parent_review_test", { p_test_run: props.run.id, p_points: pts, p_note: note || null });
    setBusy(false);
    if (error) return props.onErr(errorText(error));
    props.onDone();
  }
  return createPortal(
    <div className="sheet-backdrop" onClick={props.onClose}>
      <div className="sheet stack" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "92vh", overflowY: "auto" }}>
        <h2>{props.test?.name ?? "Test"} · {props.child}</h2>
        {props.run.max_score != null && <span className="muted small">{n1(props.run.score)} / {n1(props.run.max_score)} puan{props.run.grade ? ` · not ${props.run.grade}` : ""}</span>}
        {items.map((it) => {
          const d = (it.data ?? {}) as Record<string, unknown>;
          const a = ans(it.i);
          const f = a?.score ?? (a?.correct ? 1 : 0);
          return (
            <div key={it.i} className="stack" style={{ gap: 2, borderBottom: "1px solid var(--line)", paddingBottom: 6 }}>
              <span className="tiny muted">{it.i + 1}. {TYPE[it.method] ?? it.method} · {String(d.src ?? "")} · {n1(it.points)} p.</span>
              <span className="small"><MathPara text={String(d.q ?? "")} /> {d.expr ? <b><MathText text={String(d.expr)} /></b> : null}</span>
              <span className="small">Cevabı: <b className={it.method === "open" ? "" : f >= 0.999 ? "good-text" : "danger-text"} style={{ whiteSpace: "pre-wrap" }}>{a?.given || "—"}</b>{it.method !== "open" && f < 0.999 ? <span className="muted"> · doğrusu <MathText text={answerText(it.method, d)} /></span> : null}</span>
              {it.method === "open" && <span className="tiny muted">Örnek çözüm: <MathText text={String(d.answer ?? "")} /></span>}
            </div>
          );
        })}
        {open.length > 0 && props.run.max_score != null && <>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="small">📝 Çözüm yolu puanı</span>
            <MinuteStepper value={pts} onChange={(v) => setPts(Math.max(0, Math.min(wmax, v)))} min={0} max={wmax} step={0.5} unit={`/ ${n1(wmax)}`} label="Puan" />
          </div>
          <label className="field"><span>Not (isteğe bağlı)</span><input value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Kaydediliyor…" : "Puanı kaydet"}</button>
        </>}
        <button className="btn ghost" onClick={props.onClose}>Kapat</button>
      </div>
    </div>,
    document.body,
  );
}
