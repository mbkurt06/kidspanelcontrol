import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { useFamily } from "../lib/family";
import { errorText, supabase } from "../lib/supabase";
import { ChildChips } from "../components/ChildChips";
import { LiveTests } from "../components/LiveTests";
import { MinuteStepper } from "../components/MinuteStepper";
import { MathSolution, MathText } from "../components/MathText";
import { useBackClose } from "../lib/useBackClose";
import { ALL_SUBJECTS } from "../lib/subjects";
import { UnitProgress } from "../components/UnitProgress";

type Sess = { child_id: string; day: string; subject: string; seconds: number; cards: number; known: number; source: string | null };
type Ans = { child_id: string; card_id: string | null; item_id: string | null; sentence_id: string | null; correct: boolean; at: string };
type Deck = { id: string; name: string; subject: string; book: string | null; unit_no: number | null; section_no: number | null };
type Card = { id: string; deck_id: string; fr: string; de: string };
type SItem = { id: string; deck_id: string; type: string; data: Record<string, unknown> };
type Prog = { child_id: string; card_id: string; box: number; wrong_count: number; right_count: number };
type Test = { id: string; name: string; subject: string | null; kind: string; sections: { title?: string }[] | null };
type RAns = { i?: number; correct?: boolean; score?: number; given?: string | null; sec?: number };
type RItem = { i: number; sec?: number; pick?: string | null; method: string; points?: number; card?: string; sentence?: string; dir?: string; item?: string; data?: Record<string, unknown> };
type Run = {
  id: string; child_id: string; test_id: string; attempt: number; questions: number; correct: number; earned_minutes: number | null; passed: boolean | null;
  score: number | null; max_score: number | null; grade: number | null; needs_review: boolean | null; review_points: number | null;
  finished_at: string | null; started_at: string; seconds: number | null; items: RItem[] | null; answers: RAns[] | null; exits?: { at: string; back?: string }[] | null; seen_n?: number | null; seen24_n?: number | null;
};
type VSet = { direction: string; daily_goal: number; allow_closed: boolean };

const SNAME: Record<string, string> = Object.fromEntries(ALL_SUBJECTS.map((x) => [x.code, x.label]));
const OPEN = new Set(["writing", "open", "frei"]);
const day = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const n1 = (x: number | null | undefined) => (Math.round((Number(x) || 0) * 10) / 10).toString().replace(".", ",");
const hm = (sec: number) => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)} sa ${m % 60} dk` : `${m} dk`; };
/** "12 yeni · 8 tekrar (5'i son 24 saatte)" */
const seenText = (q: number, seen?: number | null, s24?: number | null) =>
  seen == null ? "" : `${Math.max(0, q - seen)} yeni · ${seen} tekrar${s24 ? ` (${s24}'i son 24 saatte)` : ""}`;
const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("tr-TR", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const arr = (x: unknown): string[] => (Array.isArray(x) ? x.map(String) : []);

/** Bir sorunun kısa metni ve doğru cevabı (kelime, cümle ya da kitap sorusu) */
function qa(it: RItem | undefined, cards: Map<string, Card>, sents: Map<string, { fr: string; de: string }>): [string, string] {
  if (!it) return ["", ""];
  if (it.card) { const c = cards.get(it.card); return c ? (it.dir === "de_fr" ? [c.de, c.fr] : [c.fr, c.de]) : ["(kelime)", ""]; }
  if (it.sentence) { const s = sents.get(it.sentence); return s ? (it.dir === "fr_de" ? [s.fr, s.de] : [s.de, s.fr]) : ["(cümle)", ""]; }
  const d = it.data ?? {};
  const q = String(d.expr || d.def || d.q || d.s || d.prompt || d.de || d.text || "").replace(/\[\[([^\]|]*)[^\]]*\]\]/g, "____").slice(0, 140);
  let a = "";
  if (Array.isArray(d.options) && typeof d.answer === "number") a = String((d.options as string[])[d.answer] ?? "");
  else if (it.method === "begriff") a = String(d.term ?? "");
  else if (it.method === "rf") a = d.answer ? "Richtig" : "Falsch";
  else if (d.answer != null && typeof d.answer !== "object") a = String(d.answer);
  else if (d.fr) a = String(d.fr);
  return [q, a];
}

export default function Analysis() {
  const fam = useFamily();
  const [period, setPeriod] = useState<"1" | "7" | "30">("1");
  const [sess, setSess] = useState<Sess[]>([]);
  const [ans, setAns] = useState<Ans[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [tests, setTests] = useState<Record<string, Test>>({});
  const [decks, setDecks] = useState<Deck[]>([]);
  const [cards, setCards] = useState<Map<string, Card>>(new Map());
  const [items, setItems] = useState<Map<string, SItem>>(new Map());
  const [sents, setSents] = useState<Map<string, { fr: string; de: string }>>(new Map());
  const [prog, setProg] = useState<Prog[]>([]);
  const [sets, setSets] = useState<Record<string, VSet>>({});
  const [err, setErr] = useState("");
  const [subj, setSubj] = useState<string | null>(null);
  const [unitSubj, setUnitSubj] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [hist, setHist] = useState(false);
  const [wrongN, setWrongN] = useState<{ child_id: string; subject: string; n: number }[]>([]);

  const days = Number(period);
  const from = day(new Date(Date.now() - (Math.max(days, 1) - 1) * 864e5));
  const barDays = days === 30 ? 30 : 7;
  const barFrom = day(new Date(Date.now() - (barDays - 1) * 864e5));
  const since = barFrom < from ? barFrom : from;

  const loadStatic = useCallback(async () => {
    const [d, c, it, sn, st, ch] = await Promise.all([
      supabase.from("vocab_decks").select("id,name,subject,book,unit_no,section_no").is("deleted_at", null).range(0, 1999),
      supabase.from("vocab_cards").select("id,deck_id,fr,de").is("deleted_at", null).range(0, 19999),
      // resimler (data.img) büyük: yalnızca kısa metin alanları
      supabase.from("study_items").select("id,deck_id,type,q:data->>q,expr:data->>expr,def:data->>def,term:data->>term,s:data->>s,text:data->>text,answer:data->>answer").is("deleted_at", null).range(0, 19999),
      supabase.from("vocab_sentences").select("id,fr,de").is("deleted_at", null).range(0, 19999),
      supabase.from("study_tests").select("id,name,subject,kind,sections").range(0, 999),
      supabase.from("children").select("id,vocab_settings"),
    ]);
    const e = d.error || c.error || it.error || st.error;
    if (e) return setErr(errorText(e));
    setDecks((d.data ?? []) as Deck[]);
    setCards(new Map(((c.data ?? []) as Card[]).map((x) => [x.id, x])));
    type Row = { id: string; deck_id: string; type: string } & Record<string, string | null>;
    setItems(new Map(((it.data ?? []) as Row[]).map((x) => {
      const { id, deck_id, type, ...rest } = x;
      return [id, { id, deck_id, type, data: Object.fromEntries(Object.entries(rest).filter(([, v]) => v != null)) }];
    })));
    setSents(new Map(((sn.data ?? []) as { id: string; fr: string; de: string }[]).map((x) => [x.id, x])));
    setTests(Object.fromEntries(((st.data ?? []) as Test[]).map((t) => [t.id, t])));
    setSets(Object.fromEntries(((ch.data ?? []) as { id: string; vocab_settings: VSet }[]).map((x) => [x.id, x.vocab_settings])));
  }, []);
  const load = useCallback(async () => {
    const [s, a, r, p] = await Promise.all([
      supabase.from("vocab_sessions").select("child_id,day,subject,seconds,cards,known,source").gte("day", since).range(0, 9999),
      supabase.from("vocab_answers").select("child_id,card_id,item_id,sentence_id,correct,at").gte("at", `${from}T00:00:00+01:00`).order("at", { ascending: false }).range(0, 19999),
      supabase.from("test_runs").select("id,child_id,test_id,attempt,questions,correct,earned_minutes,passed,score,max_score,grade,needs_review,review_points,finished_at,started_at,seconds,items,answers,exits,seen_n,seen24_n")
        .eq("status", "done").gte("finished_at", `${from}T00:00:00+01:00`).order("finished_at", { ascending: false }).range(0, 499),
      supabase.from("vocab_progress").select("child_id,card_id,box,wrong_count,right_count").gt("wrong_count", 0).range(0, 19999),
    ]);
    const e = s.error || a.error || r.error;
    if (e) return setErr(errorText(e));
    setSess((s.data ?? []) as Sess[]);
    setAns((a.data ?? []) as Ans[]);
    setRuns((r.data ?? []) as Run[]);
    setProg((p.data ?? []) as Prog[]);
    const w = await supabase.rpc("parent_wrong_counts");
    if (!w.error) setWrongN((w.data ?? []) as { child_id: string; subject: string; n: number }[]);
  }, [from, since]);
  useEffect(() => { loadStatic(); }, [loadStatic]);
  useEffect(() => { load(); }, [load]);

  const kids = useMemo(() => new Set(fam.statChildren.map((c) => c.id)), [fam.statChildren]);
  const name = (id: string) => fam.children.find((c) => c.id === id)?.name ?? "";
  const deckOf = useMemo(() => new Map(decks.map((d) => [d.id, d])), [decks]);
  const S = sess.filter((x) => kids.has(x.child_id) && x.day >= from);
  const R = runs.filter((x) => kids.has(x.child_id));
  const A = ans.filter((x) => kids.has(x.child_id));
  /** cevabın dersi ve destesi */
  const where = useCallback((a: Ans): Deck | undefined => {
    const did = a.card_id ? cards.get(a.card_id)?.deck_id : a.item_id ? items.get(a.item_id)?.deck_id : undefined;
    return did ? deckOf.get(did) : undefined;
  }, [cards, items, deckOf]);

  const sum = { sec: S.reduce((x, s) => x + s.seconds, 0), q: S.reduce((x, s) => x + s.cards, 0), ok: S.reduce((x, s) => x + s.known, 0) };
  const graded = R.filter((r) => r.grade);
  const earned = R.reduce((x, r) => x + (r.earned_minutes ?? 0), 0);
  const review = R.filter((r) => r.needs_review);

  // günlük tekrar
  const bars = Array.from({ length: barDays }, (_, k) => day(new Date(Date.now() - (barDays - 1 - k) * 864e5)));
  const perDay = bars.map((d) => sess.filter((s) => kids.has(s.child_id) && s.day === d).reduce((x, s) => x + s.seconds, 0));
  const maxDay = Math.max(1, ...perDay);
  const activeDays = perDay.filter((x) => x > 0).length;

  // derslere göre
  const wrongOf = (code: string) => wrongN.filter((w) => kids.has(w.child_id) && w.subject === code).reduce((a, w) => a + w.n, 0);
  const subjects = ALL_SUBJECTS.map((x) => x.code).filter((c) => S.some((s) => s.subject === c) || R.some((r) => tests[r.test_id]?.subject === c) || wrongOf(c) > 0);
  const deckStats = (code: string) => {
    const m = new Map<string, { n: number; ok: number }>();
    for (const a of A) {
      const d = where(a);
      if (!d || d.subject !== code) continue;
      const v = m.get(d.id) ?? { n: 0, ok: 0 };
      v.n++; if (a.correct) v.ok++;
      m.set(d.id, v);
    }
    return [...m.entries()].map(([id, v]) => ({ deck: deckOf.get(id)!, ...v, pct: Math.round((v.ok * 100) / v.n) }));
  };
  const hardCount = (code: string) => prog.filter((p) => kids.has(p.child_id) && (p.box <= 2 || p.wrong_count >= p.right_count) && deckOf.get(cards.get(p.card_id)?.deck_id ?? "")?.subject === code).length;
  const short = (d: Deck) => (d.name.split(" · ").length >= 3 ? d.name.split(" · ")[1] : d.name.split(" ")[0]);

  return (
    <div className="stack">
      <header className="page-head"><h1>Analiz</h1></header>
      <ChildChips />
      <div className="report-seg" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
        {([["1", "Bugün"], ["7", "7 gün"], ["30", "30 gün"]] as const).map(([k, l]) => (
          <button key={k} className={period === k ? "on" : ""} onClick={() => setPeriod(k)}>{l}</button>
        ))}
      </div>
      {err && <p className="error">{err}</p>}

      <LiveTests onChange={load} />

      {review.length > 0 && (
        <div className="card lesson-list">
          {review.map((r) => (
            <button key={r.id} className="lesson-line live-line" onClick={() => setRun(r)}>
              <span className="lesson-ico">✍️</span>
              <span className="grow"><b>{name(r.child_id)}</b> · {tests[r.test_id]?.name ?? "Test"}<br /><span className="tiny muted">puanlaman bekleniyor</span></span>
              <span className="muted">›</span>
            </button>
          ))}
        </div>
      )}

      <div className="an-grid">
        {(() => {
          // Geçmiş ekranıyla aynı: sorular ve süre görev testlerinden; kendi çalışması ayrıca (kendi işaretlediği kartlar yüzdeye katılmaz)
          const done = R.filter((r) => r.finished_at);
          const tq = done.reduce((a, r) => a + r.questions, 0), tok = done.reduce((a, r) => a + r.correct, 0);
          const tsec = done.reduce((a, r) => a + (r.seconds ?? 0), 0);
          const selfS = S.filter((x) => x.source !== "task" && x.source !== "test");
          const selfQ = selfS.reduce((a, x) => a + x.cards, 0);
          return <>
            <div><span>Test süresi</span><b>{hm(tsec)}</b>{sum.sec > tsec + 59 && <span className="tiny muted">+ kendi çalışması {hm(Math.max(0, sum.sec - tsec))}</span>}</div>
            <div><span>Çözülen soru</span><b>{tq}</b><span><span style={{ color: "var(--good)" }}>✓ {tok}</span> · <span style={{ color: "var(--bad)" }}>✗ {tq - tok}</span>{tq ? ` · %${Math.round((tok * 100) / tq)}` : ""}</span>{selfQ > 0 && <span className="tiny muted">+ kendi çalışmasında {selfQ} kart/soru</span>}</div>
          </>;
        })()}
        <div><span>Test</span><b>{R.length}{graded.length ? ` · ort. not ${n1(graded.reduce((x, r) => x + (r.grade ?? 0), 0) / graded.length)}` : ""}</b></div>
        <div><span>Testten kazanılan</span><b>{earned} dk</b></div>
      </div>

      <section className="card stack" style={{ gap: 6, cursor: "pointer" }} role="button" tabIndex={0} onClick={() => setHist(true)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setHist(true); }}>
        <span className="small muted row" style={{ justifyContent: "space-between" }}><span>Günlük tekrar · son {barDays} gün · {activeDays}/{barDays} gün çalıştı</span><span style={{ color: "var(--accent)" }}>Geçmiş ›</span></span>
        <div className="an-bars">
          {perDay.map((v, k) => (
            <span key={k} title={`${bars[k].slice(8, 10)}.${bars[k].slice(5, 7)} · ${hm(v)}`} style={{ height: `${v ? Math.max(8, (v * 100) / maxDay) : 4}%`, background: v ? "var(--good)" : "var(--line)" }} />
          ))}
        </div>
        <span className="tiny muted">{bars[0].slice(8, 10)}.{bars[0].slice(5, 7)} – bugün · en uzun gün {hm(maxDay === 1 ? 0 : maxDay)}</span>
      </section>

      <span className="small muted" style={{ margin: "4px 2px 0" }}>Derslere göre</span>
      <div className="card lesson-list">
        {!subjects.length && <p className="muted small" style={{ padding: "10px 0" }}>Bu dönemde çalışma yok.</p>}
        {subjects.map((code) => {
          const ss = S.filter((s) => s.subject === code);
          const q = ss.reduce((x, s) => x + s.cards, 0), ok = ss.reduce((x, s) => x + s.known, 0);
          const weak = deckStats(code).filter((x) => x.n >= 5).sort((a, b) => a.pct - b.pct)[0];
          const wn = wrongOf(code);
          return (
            <button key={code} className="lesson-line live-line" onClick={() => setSubj(code)}>
              <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 2, textAlign: "left" }}>
                <span>{(SNAME[code] ?? code).replace(/^[^\p{L}]+/u, "")}</span>
                <span className="tiny muted">
                  {hm(ss.reduce((x, s) => x + s.seconds, 0))}{q ? ` · %${Math.round((ok * 100) / q)}` : ""}
                  {weak && weak.pct < 80 ? ` · zayıf: ${short(weak.deck)} %${weak.pct}` : ""}{wn ? ` · ${wn} yanlış listesinde` : ""}
                </span>
              </span>
              <span className="muted">›</span>
            </button>
          );
        })}
      </div>

      <span className="small muted" style={{ margin: "4px 2px 0" }}>Dersler · ünite takibi</span>
      <div className="card lesson-list">
        {ALL_SUBJECTS.filter((x) => decks.some((d) => (d.subject ?? "fr") === x.code)).map((x) => (
          <button key={x.code} className="lesson-line live-line" onClick={() => setUnitSubj(x.code)}>
            <span className="grow">{x.label}</span>
            <span className="tiny muted">üniteler · konular · sorular</span>
            <span className="muted">›</span>
          </button>
        ))}
      </div>

      <span className="small muted" style={{ margin: "4px 2px 0" }}>Test geçmişi</span>
      <div className="card lesson-list">
        {!R.length && <p className="muted small" style={{ padding: "10px 0" }}>Bu dönemde biten test yok.</p>}
        {R.map((r) => <RunLine key={r.id} r={r} t={tests[r.test_id]} child={kids.size > 1 ? name(r.child_id) : ""} onOpen={() => setRun(r)} />)}
      </div>

      {subj && <SubjectSheet code={subj} onClose={() => setSubj(null)} stats={deckStats(subj)} short={short}
        sess={S.filter((s) => s.subject === subj)} runs={R.filter((r) => tests[r.test_id]?.subject === subj)} tests={tests}
        wrong={(() => {
          const m = new Map<string, { a: Ans; n: number }>();
          for (const a of A) {
            if (a.correct) continue;
            const d = where(a); if (!d || d.subject !== subj) continue;
            const k = a.card_id ?? a.item_id ?? a.sentence_id ?? ""; const v = m.get(k) ?? { a, n: 0 }; v.n++; m.set(k, v);
          }
          return [...m.values()].sort((x, y) => y.n - x.n).slice(0, 12).map(({ a, n }) => {
            if (a.card_id) { const c = cards.get(a.card_id); return { t: c ? `${c.fr} – ${c.de}` : "", n }; }
            const it = a.item_id ? items.get(a.item_id) : undefined;
            const [q, ans2] = qa(it ? { i: 0, method: it.type, data: it.data } : undefined, cards, sents);
            return { t: `${q}${ans2 ? ` → ${ans2}` : ""}`, n };
          });
        })()}
        hard={subj === "fr" || subj === "en" ? prog.filter((p) => kids.has(p.child_id) && deckOf.get(cards.get(p.card_id)?.deck_id ?? "")?.subject === subj)
          .sort((a, b) => b.wrong_count - a.wrong_count).slice(0, 15).map((p) => ({ c: cards.get(p.card_id)!, p, who: name(p.child_id) })) : []}
        settings={subj === "fr" || subj === "en" ? fam.statChildren.map((c) => ({ id: c.id, name: c.name, v: sets[c.id] ?? { direction: "fr_de", daily_goal: 20, allow_closed: true } })) : []}
        onSet={async (id, patch) => {
          const next = { ...(sets[id] ?? { direction: "fr_de", daily_goal: 20, allow_closed: true }), ...patch };
          setSets((x) => ({ ...x, [id]: next }));
          const { error } = await supabase.from("children").update({ vocab_settings: next }).eq("id", id);
          if (error) setErr(errorText(error));
        }}
        name={name} onRun={setRun} />}
      {unitSubj && <UnitProgress code={unitSubj} title={SNAME[unitSubj] ?? unitSubj} onClose={() => setUnitSubj(null)} />}
      {hist && <HistorySheet tests={tests} onClose={() => setHist(false)} onRun={async (id) => {
        const { data, error } = await supabase.from("test_runs").select("id,child_id,test_id,attempt,questions,correct,earned_minutes,passed,score,max_score,grade,needs_review,review_points,finished_at,started_at,seconds,items,answers,exits,seen_n,seen24_n").eq("id", id).maybeSingle();
        if (error) setErr(errorText(error)); else if (data) setRun(data as Run);
      }} />}
      {run && <RunSheet r={run} t={tests[run.test_id]} child={name(run.child_id)} cards={cards} sents={sents} onClose={() => setRun(null)} onDone={() => { setRun(null); load(); }} onErr={setErr} />}
    </div>
  );
}

function RunLine({ r, t, child, onOpen }: { r: Run; t?: Test; child: string; onOpen: () => void }) {
  const school = r.max_score != null;
  return (
    <button className="lesson-line live-line" onClick={onOpen}>
      <span className="tiny muted" style={{ width: 70 }}>{fmt(r.finished_at)}</span>
      <span className="grow small">{child ? <b>{child} · </b> : null}{t?.name ?? "Test"}{r.attempt > 1 ? ` (${r.attempt}.)` : ""}<br /><span className="tiny muted">{SNAME[t?.subject ?? "fr"] ?? ""}{r.seen_n != null ? ` · ${seenText(r.questions, r.seen_n, r.seen24_n)}` : ""}{r.seconds ? ` · ${hm(r.seconds)}` : ""}</span></span>
      <span className="small" style={{ textAlign: "right" }}>
        {school ? <>{n1(r.score)}/{n1(r.max_score)}{r.grade ? ` · not ${r.grade}` : ""}</> : <>{r.correct}/{r.questions}</>}
        <br />{r.needs_review ? <span className="tiny danger-text">puanla</span> : r.passed === false ? <span className="tiny danger-text">geçemedi</span> : <span className="tiny good-text">+{r.earned_minutes ?? 0} dk</span>}
      </span>
    </button>
  );
}

function SubjectSheet(p: {
  code: string; onClose: () => void; stats: { deck: Deck; n: number; ok: number; pct: number }[]; short: (d: Deck) => string; sess: Sess[]; runs: Run[]; tests: Record<string, Test>;
  wrong: { t: string; n: number }[]; hard: { c: Card; p: Prog; who: string }[]; settings: { id: string; name: string; v: VSet }[];
  onSet: (id: string, patch: Partial<VSet>) => void; name: (id: string) => string; onRun: (r: Run) => void;
}) {
  useBackClose(p.onClose);
  const sec = p.sess.reduce((x, s) => x + s.seconds, 0), q = p.sess.reduce((x, s) => x + s.cards, 0), ok = p.sess.reduce((x, s) => x + s.known, 0);
  const self = p.sess.filter((s) => s.source !== "task" && s.source !== "test").reduce((x, s) => x + s.seconds, 0);
  const st = [...p.stats].sort((a, b) => (a.deck.unit_no ?? 0) - (b.deck.unit_no ?? 0) || (a.deck.section_no ?? 0) - (b.deck.section_no ?? 0) || a.deck.name.localeCompare(b.deck.name));
  return createPortal(
    <div className="sheet-backdrop" onClick={p.onClose}>
      <div className="sheet stack" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "92vh", overflowY: "auto" }}>
        <h2>{SNAME[p.code]}</h2>
        <div className="an-grid">
          <div><span>Çalışma</span><b>{hm(sec)}</b></div>
          <div><span>Soru · doğru</span><b>{q} · %{q ? Math.round((ok * 100) / q) : 0}</b></div>
          <div><span>Kendi çalışması</span><b>{hm(self)}</b></div>
          <div><span>Görev testleri</span><b>{hm(sec - self)}</b></div>
        </div>
        {st.length > 0 && <div>
          <b className="small">Konulara göre başarı</b>
          {st.map((x) => (
            <div key={x.deck.id} className="unit-line">
              <span className="grow small">{p.code === "fr" || p.code === "en" ? p.short(x.deck) : x.deck.name}</span>
              <span className="unit-bar"><i style={{ width: `${x.pct}%`, background: x.pct >= 75 ? "var(--good)" : x.pct >= 50 ? "var(--warn)" : "var(--bad)" }} /></span>
              <span className="tiny muted">%{x.pct} · {x.n}</span>
            </div>
          ))}
        </div>}
        {p.wrong.length > 0 && <div>
          <b className="small">En çok yanlış yapılanlar (bu dönem)</b>
          <ul className="plain-list small">{p.wrong.map((w, k) => <li key={k}><span className="danger-text">✗{w.n}</span> {w.t}</li>)}</ul>
        </div>}
        {p.hard.length > 0 && <div>
          <b className="small">En çok zorlandığı kelimeler (genel)</b>
          <div className="vocab-hard">{p.hard.map(({ c, p: pr, who }) => <span key={pr.child_id + pr.card_id}>{c?.fr} – {c?.de} <em>✗{pr.wrong_count} ✓{pr.right_count}{p.settings.length > 1 ? ` · ${who}` : ""}</em></span>)}</div>
        </div>}
        {p.runs.length > 0 && <div>
          <b className="small">Testler</b>
          {p.runs.map((r) => <RunLine key={r.id} r={r} t={p.tests[r.test_id]} child={p.name(r.child_id)} onOpen={() => p.onRun(r)} />)}
        </div>}
        {p.settings.length > 0 && <details className="section-collapse-card">
          <summary className="section-collapse-head"><span>Çalışma ayarları</span><span className="collapse-arrow" aria-hidden="true" /></summary>
          <div className="stack">
            {p.settings.map((s) => (
              <div key={s.id} className="stack" style={{ gap: 6 }}>
                <b className="small">{s.name}</b>
                <label className="field"><span>Günlük tekrar hedefi (kart)</span>
                  <input type="number" min={5} max={200} step={5} value={s.v.daily_goal} onChange={(e) => p.onSet(s.id, { daily_goal: Math.max(5, Math.min(200, Number(e.target.value) || 20)) })} />
                </label>
                <label className="check"><input type="checkbox" checked={s.v.allow_closed} onChange={(e) => p.onSet(s.id, { allow_closed: e.target.checked })} /> Kapalı saatlerde de açık olsun</label>
              </div>
            ))}
          </div>
        </details>}
        <button className="btn ghost" onClick={p.onClose}>Kapat</button>
      </div>
    </div>,
    document.body,
  );
}

/** Biten testin cevapları; yazma / açık soruları puanla */
function RunSheet(p: { r: Run; t?: Test; child: string; cards: Map<string, Card>; sents: Map<string, { fr: string; de: string }>; onClose: () => void; onDone: () => void; onErr: (e: string) => void }) {
  useBackClose(p.onClose);
  const nav = useNavigate();
  const [rep, setRep] = useState(false);
  /** Aynı soruları (ya da yalnızca yanlışları) yeni bir test olarak kaydet, görev ekranını aç */
  async function repeat(onlyWrong: boolean) {
    setRep(true);
    const { data: orig, error: e1 } = await supabase.from("study_tests").select("*").eq("id", p.r.test_id).maybeSingle();
    if (e1 || !orig) { setRep(false); return p.onErr(e1 ? errorText(e1) : "Test bulunamadı"); }
    const list = (p.r.items ?? []).filter((it) => {
      if (!onlyWrong) return true;
      const a = (p.r.answers ?? []).find((x) => x.i === it.i);
      return Math.max(0, Math.min(1, a?.score ?? (a?.correct ? 1 : 0))) < 0.999;
    }).map(({ i: _i, pick: _p, ...rest }) => rest);
    if (!list.length) { setRep(false); return p.onErr("Tekrar edilecek soru yok."); }
    const { id: _id, created_at: _c, ...rest } = orig as Record<string, unknown>;
    const row = { ...rest, name: orig.name, mix: { ...((orig.mix as object) ?? {}), fixed: list } };
    const { data: nt, error } = await supabase.from("study_tests").insert(row).select("id").single();
    setRep(false);
    if (error || !nt) return p.onErr(error ? errorText(error) : "Kaydedilemedi");
    nav(`/tasks/new?test=${nt.id}&child=${p.r.child_id}`);
  }
  const items = p.r.items ?? [];
  const ans = (i: number) => (p.r.answers ?? []).find((a) => a.i === i);
  const fracOf = (it: RItem) => { const a = ans(it.i); return Math.max(0, Math.min(1, a?.score ?? (a?.correct ? 1 : 0))); };
  const open = items.filter((it) => OPEN.has(it.method));
  const wmax = open.reduce((a, it) => a + (Number(it.points) || 0), 0);
  const auto = open.reduce((a, it) => a + (Number(ans(it.i)?.score) || 0) * (Number(it.points) || 0), 0);
  const [pts, setPts] = useState<number>(Math.round((p.r.review_points ?? auto) * 2) / 2);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const { error } = await supabase.rpc("parent_review_test", { p_test_run: p.r.id, p_points: pts, p_note: note || null });
    setBusy(false);
    if (error) return p.onErr(errorText(error));
    p.onDone();
  }
  const secTitle = (k?: number) => (k != null && k >= 0 ? p.t?.sections?.[k]?.title : undefined);
  // Her sorunun bu testten önceki geçmişi: kaç kez soruldu, kaç doğru, son ne zaman
  const keyOf = (it: RItem) => it.item ?? it.card ?? it.sentence ?? "";
  const [hist, setHist] = useState<Map<string, { n: number; ok: number; last: string }> | null>(null);
  const [solOpen, setSolOpen] = useState<Record<number, boolean>>({});
  const [allOpen, setAllOpen] = useState(false);
  const [filt, setFilt] = useState<"all" | "ok" | "bad" | "new" | "rep" | "wl">("all");
  useEffect(() => {
    const its = p.r.items ?? [];
    const ids = (k: "item" | "card" | "sentence") => [...new Set(its.map((it) => it[k]).filter((x): x is string => !!x))];
    const q = (col: string, list: string[]) => list.length
      ? supabase.from("vocab_answers").select(`${col},correct,at`).eq("child_id", p.r.child_id).lt("at", p.r.started_at).in(col, list).range(0, 9999)
      : Promise.resolve({ data: [] as Record<string, unknown>[], error: null });
    Promise.all([q("item_id", ids("item")), q("card_id", ids("card")), q("sentence_id", ids("sentence"))]).then((rs) => {
      const m = new Map<string, { n: number; ok: number; last: string }>();
      rs.forEach((r, k) => {
        const col = ["item_id", "card_id", "sentence_id"][k];
        for (const x of ((r.data ?? []) as unknown as Record<string, unknown>[])) {
          const id = String(x[col]); const v = m.get(id) ?? { n: 0, ok: 0, last: "" };
          v.n++; if (x.correct) v.ok++; if (String(x.at) > v.last) v.last = String(x.at);
          m.set(id, v);
        }
      });
      setHist(m);
    });
  }, [p.r.id]);
  const real = items.filter((it) => it.method !== "intro");
  const newN = hist ? real.filter((it) => !hist.get(keyOf(it))?.n).length : null;
  const wrongPick = real.filter((it) => it.pick === "wrong").length;
  return createPortal(
    <div className="sheet-backdrop" onClick={p.onClose}>
      <div className="sheet stack" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "92vh", overflowY: "auto" }}>
        <h2>{p.t?.name ?? "Test"} · {p.child}</h2>
        <span className="muted small">
          {fmt(p.r.finished_at)} · {p.r.max_score != null ? `${n1(p.r.score)} / ${n1(p.r.max_score)} puan${p.r.grade ? ` · not ${p.r.grade}` : ""}` : `${p.r.correct}/${p.r.questions} doğru`}
          {p.r.seconds ? ` · ${hm(p.r.seconds)} sürdü` : ""} · +{p.r.earned_minutes ?? 0} dk
        </span>
        {(() => {
          // üstteki sayılara basınca liste o gruba süzülür; tekrar basınca hepsi
          const okN = real.filter((it) => fracOf(it) >= 0.999).length;
          const chip = (k: typeof filt, label: string) => (
            <button type="button" className={`chip small ${filt === k ? "on" : ""}`} onClick={() => setFilt(filt === k ? "all" : k)}>{label}</button>
          );
          return (
            <div className="row gap-xs" style={{ flexWrap: "wrap" }}>
              {chip("all", `${real.length} soru`)}
              {chip("ok", `✓ ${okN} doğru`)}
              {chip("bad", `✗ ${real.length - okN} yanlış`)}
              {newN != null && chip("new", `🆕 ${newN} yeni`)}
              {newN != null && chip("rep", `🔁 ${real.length - newN} tekrar`)}
              {wrongPick > 0 && chip("wl", `❌ ${wrongPick} yanlış listesinden`)}
            </div>
          );
        })()}
        {(p.r.exits?.length ?? 0) > 0 && <span className="tiny muted">🚪 {p.r.exits!.length} kez testten çıktı: {p.r.exits!.map((e) => {
          const t = new Date(e.at).toLocaleTimeString("tr-TR", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });
          return e.back ? `${t} (${Math.max(1, Math.round((new Date(e.back).getTime() - new Date(e.at).getTime()) / 60000))} dk dışarıda)` : `${t} (dönmedi)`;
        }).join(" · ")}</span>}
        <div className="report-seg" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
          <button className={!allOpen ? "on" : ""} onClick={() => { setAllOpen(false); setSolOpen({}); }}>Kısa liste</button>
          <button className={allOpen ? "on" : ""} onClick={() => setAllOpen(true)}>Tümü çözümlerle</button>
        </div>
        {!allOpen && <span className="tiny muted">Ayrıntı ve çözüm için soruya bas.</span>}
        {items.filter((it) => {
          if (filt === "all") return true;
          if (it.method === "intro") return false;
          if (filt === "ok") return fracOf(it) >= 0.999;
          if (filt === "bad") return fracOf(it) < 0.999;
          if (filt === "wl") return it.pick === "wrong";
          const seen = !!hist?.get(keyOf(it))?.n;
          return filt === "new" ? !seen : seen;
        }).map((it) => {
          const a = ans(it.i);
          const f = Math.max(0, Math.min(1, a?.score ?? (a?.correct ? 1 : 0)));
          const [q, right] = qa(it, p.cards, p.sents);
          const free = OPEN.has(it.method);
          const d = it.data ?? {};
          const isOpen = allOpen || !!solOpen[it.i];
          const toggle = () => { if (!allOpen) setSolOpen((x) => ({ ...x, [it.i]: !x[it.i] })); };
          return (
            <div key={it.i} className="live-row" role="button" tabIndex={0} style={{ cursor: allOpen ? undefined : "pointer" }} onClick={toggle}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } }}>
              <b className={free ? "" : f >= 0.999 ? "good-text" : f > 0 ? "" : "danger-text"}>{free ? "✍️" : f >= 0.999 ? "✓" : f > 0 ? "≈" : "✗"}</b>
              <span className="grow small">
                <span className="muted">{it.i + 1}.{secTitle(it.sec) ? ` ${secTitle(it.sec)} ·` : ""} </span>
                {d.expr ? <>{isOpen && d.q ? <span className="tiny muted">{String(d.q)} </span> : null}<MathText text={String(d.expr)} /></> : q}
                {!free && f < 0.999 && right ? <><br /><span className="tiny muted">doğrusu {right}</span></> : null}
                {(() => {
                  // her sorunun hizasında: yeni mi / kaçıncı kez, önceki sonuçlar, nereden seçildi, süre
                  const h = hist?.get(keyOf(it));
                  const from = it.pick === "wrong" ? " · yanlış listesinden" : it.pick === "once" ? " · 1 kez bilmişti" : it.pick === "solid" ? " · sağlam bildiği" : "";
                  const t = "";
                  const hs = !hist ? "" : h?.n ? `🔁 ${h.n + 1}. kez · önceki ${h.ok}✓ ${h.n - h.ok}✗${isOpen ? ` · son ${fmt(h.last).slice(0, 5)}` : ""}` : "🆕 yeni";
                  return hs || t ? <><br /><span className="tiny muted">{hs}{from}{t}</span></> : null;
                })()}
                {isOpen && <>
                  {(() => {
                    // Seçenekler: çoktan seçmeli (mc), çok seçmeli (multi) ya da doğru cevap + yanlış şıklar (num vb.)
                    const g = a?.given != null ? String(a.given).trim() : "";
                    let opts: { t: string; ok: boolean; chosen: boolean }[] = [];
                    if (Array.isArray(d.options) && (it.method === "mc" || it.method === "multi")) {
                      const right = it.method === "multi" ? new Set(Array.isArray(d.answer) ? (d.answer as unknown[]).map(Number) : [])
                        : new Set([Number(d.answer), ...(Array.isArray(d.also) ? (d.also as unknown[]).map(Number) : [])]);
                      opts = (d.options as unknown[]).map((o, k) => {
                        const t = String(o).trim();
                        const chosen = it.method === "multi" ? g.split(/\s*[;|]\s*|,\s+/).includes(t) || (g.includes(t) && t.length > 1) : g === t;
                        return { t, ok: right.has(k), chosen };
                      });
                    } else if (Array.isArray(d.wrong) && (d.wrong as unknown[]).length && d.answer != null) {
                      opts = [String(d.answer), ...(d.wrong as unknown[]).slice(0, 3).map(String)].map((t, k) => ({ t, ok: k === 0, chosen: g === t.trim() }));
                    }
                    if (!opts.length) return null;
                    return (
                      <span className="stack" style={{ gap: 1, margin: "4px 0 0" }}>
                        <span className="tiny muted">Seçenekler</span>
                        {opts.map((o, k) => <span key={k} className={`tiny ${o.ok ? "good-text" : o.chosen ? "danger-text" : "muted"}`}>{o.ok ? "✓" : o.chosen ? "✗" : "·"} <MathText text={o.t} />{o.chosen ? " ← seçti" : ""}</span>)}
                      </span>
                    );
                  })()}
                  {f >= 0.999 && right ? <><br /><span className="tiny muted">doğru cevap {right}</span></> : null}
                  {free && (d.model || d.answer) ? <><br /><span className="tiny muted">örnek: {String(d.model ?? d.answer)}</span></> : null}
                  {free && arr(d.check).length ? <><br /><span className="tiny muted">kontrol: {arr(d.check).join(" · ")}</span></> : null}
                  {typeof d.sol === "string" && d.sol.trim() ? <span style={{ display: "block", background: "var(--surface-2, rgba(127,127,127,.08))", borderRadius: 8, padding: "6px 8px", marginTop: 4 }}>
                    <span className="tiny muted">Çözüm</span>
                    {p.t?.subject === "math" || it.method === "rechnen" ? <MathSolution sol={String(d.sol)} /> : <span className="small" style={{ display: "block", whiteSpace: "pre-wrap" }}>{String(d.sol)}</span>}
                  </span> : null}
                </>}
              </span>
              <span className={`small ${free || f >= 0.999 ? "" : "danger-text"}`} style={{ whiteSpace: "pre-wrap", maxWidth: free ? "55%" : "40%", textAlign: "right" }}>{a?.given || "—"}
                {a?.sec != null && <><br /><span className="tiny muted">⏱ {a.sec >= 60 ? `${Math.floor(a.sec / 60)} dk ${a.sec % 60} sn` : `${a.sec} sn`}</span></>}</span>
            </div>
          );
        })}
        {open.length > 0 && p.r.max_score != null && <>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="small">✍️ Yazma / açık soru puanı</span>
            <MinuteStepper value={pts} onChange={(v) => setPts(Math.max(0, Math.min(wmax, v)))} min={0} max={wmax} step={0.5} unit={`/ ${n1(wmax)}`} label="Puan" />
          </div>
          <label className="field"><span>Not (isteğe bağlı)</span><input value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Kaydediliyor…" : p.r.needs_review ? "Puanı kaydet" : "Puanı güncelle"}</button>
        </>}
        <div className="row gap-xs" style={{ flexWrap: "wrap" }}>
          <button className="btn small" disabled={rep} onClick={() => repeat(false)}>🔁 Aynı soruları tekrar ver</button>
          {items.some((it) => { const a = ans(it.i); return Math.max(0, Math.min(1, a?.score ?? (a?.correct ? 1 : 0))) < 0.999; }) &&
            <button className="btn small" disabled={rep} onClick={() => repeat(true)}>❌ Sadece yanlışlarını ver</button>}
        </div>
        <span className="tiny muted">Bu sorulardan yeni bir test oluşturulur ve görev ekranı açılır; çocuğu ve süreyi orada seçersin.</span>
        <button className="btn ghost" onClick={p.onClose}>Kapat</button>
      </div>
    </div>,
    document.body,
  );
}

/** Çalışma geçmişi: günlük / haftalık / aylık çubuklar; çubuğa basınca o dönemin detayı (testler, çalışmalar, dersler, görevler) */
type HSess = { child_id: string; day: string; subject: string | null; seconds: number; cards: number; known: number; source: string | null; method: string | null; started_at: string; test_run_id: string | null };
type HRun = { id: string; child_id: string; test_id: string; questions: number; correct: number; earned_minutes: number | null; finished_at: string; score: number | null; max_score: number | null; grade: number | null; seen_n: number | null; seen24_n: number | null; seconds: number | null; started_at: string };
type HTask = { id: string; child_id: string; day: string; status: string; granted_minutes: number | null; round?: number; task: { title: string } | null };
const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mondayOf = (iso: string) => { const d = new Date(iso + "T12:00:00Z"); return addDays(iso, -((d.getUTCDay() + 6) % 7)); };
const TRDAY = ["Pz", "Pt", "Sa", "Ça", "Pe", "Cu", "Ct"];
const TRMON = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const dm = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

function HistorySheet(p: { onClose: () => void; tests: Record<string, Test>; onRun: (id: string) => void }) {
  useBackClose(p.onClose);
  const fam = useFamily();
  const kids = fam.statChildren;
  const ids = useMemo(() => new Set(kids.map((c) => c.id)), [kids]);
  const today = day(new Date());
  const [mode, setMode] = useState<"d" | "w" | "m">("d");
  const [off, setOff] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const [data, setData] = useState<{ s: HSess[]; r: HRun[] } | null>(null);
  const [err, setErr] = useState("");

  // çubuklar: [başlangıç, bitiş (dahil), etiket]
  const buckets = useMemo(() => {
    const out: [string, string, string][] = [];
    if (mode === "d") {
      const end = addDays(today, -7 * off);
      for (let k = 6; k >= 0; k--) { const d = addDays(end, -k); out.push([d, d, TRDAY[new Date(d + "T12:00:00Z").getUTCDay()]]); }
    } else if (mode === "w") {
      const end = addDays(mondayOf(today), -56 * off);
      for (let k = 7; k >= 0; k--) { const a = addDays(end, -7 * k); out.push([a, addDays(a, 6), dm(a)]); }
    } else {
      const [y0, m0] = today.split("-").map(Number);
      for (let k = 5; k >= 0; k--) {
        const idx = y0 * 12 + (m0 - 1) - 6 * off - k; const y = Math.floor(idx / 12), m = idx % 12;
        const a = `${y}-${String(m + 1).padStart(2, "0")}-01`; const b = addDays(`${m === 11 ? y + 1 : y}-${String(m === 11 ? 1 : m + 2).padStart(2, "0")}-01`, -1);
        out.push([a, b, TRMON[m]]);
      }
    }
    return out;
  }, [mode, off, today]);
  const from = buckets[0][0], to = buckets[buckets.length - 1][1];

  useEffect(() => {
    let live = true;
    setData(null); setErr("");
    Promise.all([
      supabase.from("vocab_sessions").select("child_id,day,subject,seconds,cards,known,source,method,started_at,test_run_id").gte("day", from).lte("day", to).order("started_at").range(0, 19999),
      supabase.from("test_runs").select("id,child_id,test_id,questions,correct,earned_minutes,finished_at,score,max_score,grade,seen_n,seen24_n,seconds,started_at").eq("status", "done")
        .gte("finished_at", `${from}T00:00:00+01:00`).lte("finished_at", `${addDays(to, 1)}T00:00:00+01:00`).order("finished_at").range(0, 4999),
    ]).then(([s, r]) => {
      if (!live) return;
      const e = s.error || r.error;
      if (e) return setErr(errorText(e));
      setData({ s: (s.data ?? []) as HSess[], r: (r.data ?? []) as HRun[] });
    });
    return () => { live = false; };
  }, [from, to]);
  useEffect(() => { setSel(mode === "d" && off === 0 ? 6 : null); }, [mode, off]);

  const S = (data?.s ?? []).filter((x) => ids.has(x.child_id));
  const R = (data?.r ?? []).filter((x) => ids.has(x.child_id));
  const inB = (d: string, b: [string, string, string]) => d >= b[0] && d <= b[1];
  const runDay = (r: HRun) => day(new Date(r.finished_at));
  const per = buckets.map((b) => kids.map((c) => S.filter((s) => s.child_id === c.id && inB(s.day, b)).reduce((x, s) => x + s.seconds, 0)));
  const tot = per.map((v) => v.reduce((a, x) => a + x, 0));
  const max = Math.max(1, ...tot);
  const name = (id: string) => fam.children.find((c) => c.id === id)?.name ?? "";
  const color = (id: string) => fam.children.find((c) => c.id === id)?.color ?? "var(--good)";
  const many = kids.length > 1;

  const b = sel != null ? buckets[sel] : null;
  const bs = b ? S.filter((s) => inB(s.day, b)) : [];
  const br = b ? R.filter((r) => inB(runDay(r), b)) : [];
  const q = bs.reduce((a, s) => a + s.cards, 0), ok = bs.reduce((a, s) => a + s.known, 0);
  const earnedT = br.reduce((a, r) => a + (r.earned_minutes ?? 0), 0);
  const rq = { n: br.reduce((a, r) => a + r.questions, 0), ok: br.reduce((a, r) => a + r.correct, 0),
    seen: br.some((r) => r.seen_n != null) ? br.reduce((a, r) => a + (r.seen_n ?? 0), 0) : null };
  const subj = ALL_SUBJECTS.map((x) => x.code).map((c) => {
    const ss = bs.filter((s) => (s.subject ?? "fr") === c);
    return { c, sec: ss.reduce((a, s) => a + s.seconds, 0), n: ss.reduce((a, s) => a + s.cards, 0), ok: ss.reduce((a, s) => a + s.known, 0) };
  }).filter((x) => x.sec > 0 || x.n > 0);
  // test olmayan çalışmalar (kendi tekrarı, ders çalışma)
  const free = bs.filter((s) => !s.test_run_id);
  const tm = (iso: string) => new Date(iso).toLocaleString("tr-TR", { timeZone: "Europe/Berlin", ...(mode === "d" ? {} : { day: "2-digit", month: "2-digit" }), hour: "2-digit", minute: "2-digit" });
  const lines = [
    ...br.map((r) => ({ at: r.finished_at, k: "r" as const, r })),
    ...free.map((s) => ({ at: s.started_at, k: "s" as const, s })),
  ].sort((x, y) => x.at.localeCompare(y.at));

  return createPortal(
    <div className="sheet-backdrop" onClick={p.onClose}>
      <div className="sheet stack" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "94vh", overflowY: "auto" }}>
        <h2>Çalışma geçmişi{kids.length === 1 ? ` · ${kids[0].name}` : ""}</h2>
        <ChildChips />
        <div className="report-seg" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
          {([["d", "Günlük"], ["w", "Haftalık"], ["m", "Aylık"]] as const).map(([k, l]) => (
            <button key={k} className={mode === k ? "on" : ""} onClick={() => { setMode(k); setOff(0); }}>{l}</button>
          ))}
        </div>
        {err && <p className="error">{err}</p>}
        <section className="card stack" style={{ gap: 6 }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <button className="btn ghost small" onClick={() => setOff((x) => x + 1)} aria-label="Önceki">‹</button>
            <span className="small muted">{dm(from)}.{from.slice(0, 4)} – {dm(to)} · toplam {hm(tot.reduce((a, x) => a + x, 0))}</span>
            <button className="btn ghost small" disabled={off === 0} onClick={() => setOff((x) => Math.max(0, x - 1))} aria-label="Sonraki">›</button>
          </div>
          <div className="an-bars" style={{ height: 130 }}>
            {buckets.map((bk, k) => (
              <span key={k} role="button" tabIndex={0} title={`${bk[2]} · ${hm(tot[k])}`} onClick={() => setSel(k)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setSel(k); }}
                style={{ height: `${tot[k] ? Math.max(8, (tot[k] * 100) / max) : 4}%`, display: "flex", flexDirection: "column-reverse", overflow: "hidden", cursor: "pointer",
                  background: tot[k] ? undefined : "var(--line)", outline: sel === k ? "2px solid var(--accent)" : undefined, outlineOffset: 2 }}>
                {tot[k] > 0 && kids.map((c, i) => per[k][i] > 0 && <i key={c.id} style={{ display: "block", height: `${(per[k][i] * 100) / tot[k]}%`, background: many ? color(c.id) : "var(--good)" }} />)}
              </span>
            ))}
          </div>
          <div className="row tiny muted" style={{ gap: 4 }}>{buckets.map((bk, k) => <span key={k} style={{ flex: 1, textAlign: "center", color: sel === k ? "var(--accent)" : undefined }}>{bk[2]}</span>)}</div>
          {many && <div className="row tiny muted" style={{ gap: 10 }}>{kids.map((c) => <span key={c.id}><i style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: color(c.id), marginRight: 4 }} />{c.name}</span>)}</div>}
        </section>

        {!data && !err && <p className="muted small">Yükleniyor…</p>}
        {data && !b && <p className="muted small">Detay için bir çubuğa bas.</p>}
        {data && b && (
          <section className="card stack" style={{ gap: 8 }}>
            <b>{b[0] === b[1] ? new Date(b[0] + "T12:00:00Z").toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" }) : `${dm(b[0])} – ${dm(b[1])}`} · {hm(bs.reduce((a, s) => a + s.seconds, 0))}</b>
            <div className="an-grid">
              <div><span>Test</span><b>{br.length}</b></div>
              <div><span>Test süresi</span><b>{hm(br.reduce((a, r) => a + (r.seconds ?? 0), 0))}</b></div>
              <div><span>Çözülen soru</span><b>{rq.n}</b><span><span style={{ color: "var(--good)" }}>✓ {rq.ok}</span> · <span style={{ color: "var(--bad)" }}>✗ {rq.n - rq.ok}</span>{rq.n ? ` · %${Math.round((rq.ok * 100) / rq.n)}` : ""}</span></div>
              <div><span>Testten kazanılan</span><b>{earnedT} dk</b></div>
            </div>
            {rq.n > 0 && <span className="tiny muted">Test soruları: {rq.n} · {rq.seen != null ? `${rq.n - rq.seen} yeni · ${rq.seen} tekrar` : ""}{q > rq.n ? ` · kendi çalışmasıyla toplam ${q} soru, %${q ? Math.round((ok * 100) / q) : 0} doğru` : ""}</span>}

            <span className="small muted">Testler ve çalışmalar</span>
            {!lines.length && <span className="tiny muted">Bu dönemde çalışma yok.</span>}
            {lines.map((x, i) => x.k === "r" ? (
              <button key={i} className="lesson-line live-line" onClick={() => p.onRun(x.r.id)}>
                <span className="grow small">{tm(x.r.finished_at)} · {many ? `${name(x.r.child_id)} · ` : ""}{p.tests[x.r.test_id]?.name ?? "Test"}
                  {p.tests[x.r.test_id]?.subject ? <span className="muted"> · {SNAME[p.tests[x.r.test_id]!.subject!] ?? ""}</span> : null}
                  {x.r.seen_n != null ? <><br /><span className="tiny muted">{seenText(x.r.questions, x.r.seen_n, x.r.seen24_n)}{x.r.seconds ? ` · ${hm(x.r.seconds)}` : ""}</span></> : null}</span>
                <span className="tiny muted">{x.r.max_score ? `${n1(x.r.score)}/${n1(x.r.max_score)} puan${x.r.grade ? ` · not ${x.r.grade}` : ""}` : `${x.r.correct}/${x.r.questions}`} · +{x.r.earned_minutes ?? 0} dk</span>
                <span className="muted">›</span>
              </button>
            ) : (
              <div key={i} className="row" style={{ justifyContent: "space-between", gap: 8, fontSize: 13, padding: "4px 0" }}>
                <span>{tm(x.s.started_at)} · {many ? `${name(x.s.child_id)} · ` : ""}{SNAME[x.s.subject ?? "fr"] ?? ""} · {x.s.source === "task" ? "görev çalışması" : "kendi çalışması"}</span>
                <span className="tiny muted">{hm(x.s.seconds)} · {x.s.cards} soru · %{x.s.cards ? Math.round((x.s.known * 100) / x.s.cards) : 0}</span>
              </div>
            ))}

            {subj.length > 0 && <span className="small muted">Derslere göre</span>}
            {subj.map((x) => (
              <div key={x.c} className="row" style={{ justifyContent: "space-between", fontSize: 13 }}>
                <span>{SNAME[x.c]}</span><span className="tiny muted">{hm(x.sec)} · {x.n} soru · %{x.n ? Math.round((x.ok * 100) / x.n) : 0}</span>
              </div>
            ))}

          </section>
        )}
      </div>
    </div>,
    document.body,
  );
}
