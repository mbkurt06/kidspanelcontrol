import { useCallback, useEffect, useMemo, useState } from "react";
import { LocksBanner } from "../components/LocksBanner";
import { GateRules, gatePick } from "../components/GateRules";
import { createPortal } from "react-dom";
import { useFamily } from "../lib/family";
import { errorText, supabase } from "../lib/supabase";
import { ChildChips } from "../components/ChildChips";
import { Link, useSearchParams } from "react-router-dom";
import { MinuteStepper } from "../components/MinuteStepper";
import { Info } from "../components/Info";
import { Icon } from "../components/Icon";
import { ReportsBanner } from "../components/ReportsBanner";
import { useBackClose } from "../lib/useBackClose";

type Deck = { id: string; name: string; created_by_child: string | null; created_at: string; book?: string | null; unit_no?: number | null };
type Card = { id: string; deck_id: string; fr: string; de: string; example: string | null; created_by_child: string | null; created_at: string; optional?: boolean };
type Prog = { child_id: string; card_id: string; box: number; right_count: number; wrong_count: number; due_on: string | null };
type Study = { child_id: string; deck_id: string };
type Sess = { child_id: string; day: string; cards: number; known: number; unknown: number; seconds: number; method?: string; direction?: string | null; wrong_cards?: string[]; started_at?: string; source?: string; test_run_id?: string | null };
type Sent = { id: string; deck_id: string; fr: string; de: string; sort: number | null };
type TRun = { breakdown?: Record<string, { n: number; good: number }> | null; id: string; child_id: string; test_id: string; task_run_id: string | null; attempt: number; questions: number; correct: number; earned_minutes: number | null; passed: boolean | null; seconds: number | null; started_at: string | null; finished_at: string | null; status: string; score?: number | null; max_score?: number | null; grade?: number | null; section_scores?: Record<string, { score: number; max: number }> | null; needs_review?: boolean | null; review_points?: number | null; items?: { i: number; sec: number; method: string; points: number; data?: Record<string, unknown> }[] | null; answers?: { i?: number; given?: string | null; score?: number }[] | null };
type STest = { id: string; family_id: string; name: string; subject: string; deck_ids: string[]; source: string; mix: Record<string, unknown> | null; methods: Record<string, number>; direction: string; reward_minutes: number; reward_mode: "per" | "bar" | "grade"; pass_pct: number; attempts: number;
  kind?: string; sections?: Sec[] | null; time_limit_min?: number | null; grade_scale?: { min: number; grade: number }[] | null; reward_by_grade?: Record<string, number> | null; pass_grade?: number | null };
type Sec = { type: string; count: number; points: number; title: string };
const KIND: Record<string, string> = { practice: "📝 Alıştırma testi", school_test: "🏫 Okul testi", school_exam: "🎓 Okul sınavı" };
const SEC_TYPE: Record<string, string> = { words: "Kelime (yazma)", translate: "Çeviri (cümle)", conj: "Fiil çekimi", adjtable: "Sıfat tablosu", adjagree: "Sıfat uyumu", order: "Cümle kur (à/au/aux)", reading: "Okuma", writing: "Yazma (sen puanlarsın)" };
const DEF_SCALE = [{ min: 87.5, grade: 1 }, { min: 75, grade: 2 }, { min: 62.5, grade: 3 }, { min: 50, grade: 4 }, { min: 25, grade: 5 }, { min: 0, grade: 6 }];
const TEMPLATES: Record<string, { sections: Sec[]; time: number }> = {
  school_test: { time: 20, sections: [
    { type: "words", count: 6, points: 6, title: "Kelime" }, { type: "conj", count: 6, points: 6, title: "Fiil çekimi" },
    { type: "adjagree", count: 6, points: 6, title: "Sıfatlar" }, { type: "order", count: 3, points: 6, title: "Cümle kur" }] },
  school_exam: { time: 45, sections: [
    { type: "words", count: 8, points: 8, title: "Kelime" }, { type: "conj", count: 6, points: 6, title: "Gramer · fiil" },
    { type: "adjagree", count: 6, points: 6, title: "Gramer · sıfat" }, { type: "translate", count: 5, points: 5, title: "Çeviri" },
    { type: "writing", count: 1, points: 13, title: "Yazma" }, { type: "reading", count: 1, points: 12, title: "Okuma" }] },
};
const n1 = (x: number | null | undefined) => (Math.round((Number(x) || 0) * 10) / 10).toString();
const METHOD: Record<string, string> = { flip: "🃏 Kart çevir", write: "✍️ Kelime yaz", quiz: "✅ Seçmeli test", match: "🔗 Eşleştir", build: "🧩 Cümle kur", sentence: "📝 Cümle çevir", test: "📝 Test", mixed: "🔀 Karışık", learn: "🚀 Ders" };
const SRC_LABEL: Record<string, string> = { self: "Kendi", selftest: "🧪 Kendi testi", learn: "🚀 Öğren dersi", task: "📝 Görev testi", test: "📝 Test" };
const CAT: Record<string, string> = { hard: "Zorlandıkları", due: "Tekrar zamanı gelen", learning: "Çalıştıkları", stale: "Uzun süredir görmediği", new: "Yeni", known: "Bildikleri" };
const SMART_KEYS = ["hard", "due", "learning", "stale", "new"] as const;
const SMART_DEF: Record<string, number> = { hard: 30, due: 25, learning: 15, stale: 10, new: 20 };
const SUBJECTS: Record<string, string> = { fr: "🇫🇷 Fransızca", en: "🇬🇧 İngilizce", math: "➗ Matematik" };
const SOURCE: Record<string, string> = { smart: "🧠 Akıllı", studied: "Çalıştığı", hard: "Zorlandığı", all: "Ünitenin hepsi", pick: "Tek tek" };
const SOURCE_HELP: Record<string, string> = {
  smart: "Orbit çocuğun durumuna göre kelimeleri karıştırır. Oranları aşağıdan değiştirebilirsin.",
  studied: "Önce çalıştığı kelimeler; yetmezse ünitenin yeni kelimeleri eklenir.",
  hard: "Önce çok yanlış yaptığı kelimeler, sonra diğerleri.",
  all: "Seçili ünitelerin tüm kelimelerinden rastgele.",
  pick: "Sadece aşağıda işaretlediğin kelimeler.",
};
/** Kelime dersi dili (fr | en). Kartlardaki "fr" alanı yabancı kelimedir. Aynı anda tek Vocab sayfası açık olduğu için modül değişkeni. */
const LANGS = {
  fr: { code: "fr", flag: "🇫🇷", name: "Fransızca", ex: "le chat - die Katze" },
  en: { code: "en", flag: "🇬🇧", name: "İngilizce", ex: "the cat - die Katze" },
};
let L = LANGS.fr;
const DIRS: Record<string, string> = { de_fr: "🇩🇪→🌐", fr_de: "🌐→🇩🇪", mixed: "🔀" };
type VSet = { direction: string; daily_goal: number; allow_closed: boolean };

const dirLabels = (): Record<string, string> => ({ de_fr: `🇩🇪 → ${L.flag}`, fr_de: `${L.flag} → 🇩🇪`, mixed: "🔀 Karışık" });

/** "le chat - die Katze" satırları (ayraç: tab, " = ", " - ", " – ", ";") */
function parseLines(t: string) {
  return t.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const sep = ["\t", " = ", " - ", " – ", ";", "="].find((x) => l.includes(x));
    if (!sep) return null;
    const i = l.indexOf(sep);
    const fr = l.slice(0, i).trim(), de = l.slice(i + sep.length).trim();
    return fr && de ? { fr, de } : null;
  }).filter(Boolean) as { fr: string; de: string }[];
}

export default function Vocab({ lang = "fr" }: { lang?: "fr" | "en" }) {
  L = LANGS[lang];
  const fam = useFamily();
  const [params, setParams] = useSearchParams();
  const tab0 = params.get("tab");
  const tab = (tab0 === "tests" || tab0 === "decks" ? tab0 : "decks") as "report" | "tests" | "decks";
  const setTab = (t: string) => setParams((p) => { p.set("tab", t); return p; }, { replace: true });
  const [decks, setDecks] = useState<Deck[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [prog, setProg] = useState<Prog[]>([]);
  const [study, setStudy] = useState<Study[]>([]);
  const [sess, setSess] = useState<Sess[]>([]);
  const [runs, setRuns] = useState<TRun[]>([]);
  const [tests, setTests] = useState<STest[]>([]);
  const [sentN, setSentN] = useState<Record<string, number>>({});
  const [sents, setSents] = useState<Sent[]>([]);
  const [unitOpen, setUnitOpen] = useState<{ deck: Deck; child: string | null } | null>(null);
  const [sets, setSets] = useState<Record<string, VSet>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [newName, setNewName] = useState("");
  const [period, setPeriod] = useState<"today" | "7" | "30">("today");
  const [editTest, setEditTest] = useState<STest | null>(null);
  const [review, setReview] = useState<TRun | null>(null);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 31 * 864e5).toISOString().slice(0, 10);
    const [d, c, p, s, ss, ch, tr, st, sn] = await Promise.all([
      supabase.from("vocab_decks").select("*").eq("subject", lang).is("deleted_at", null).order("created_at", { ascending: false }),
      supabase.from("vocab_cards").select("*").is("deleted_at", null).order("sort", { nullsFirst: false }).order("created_at").range(0, 9999),
      supabase.from("vocab_progress").select("child_id,card_id,box,right_count,wrong_count,due_on").range(0, 19999),
      supabase.from("vocab_study").select("child_id,deck_id"),
      supabase.from("vocab_sessions").select("child_id,day,cards,known,unknown,seconds,method,direction,wrong_cards,started_at,source,test_run_id,deck_ids").eq("subject", lang).gte("day", since).order("started_at", { ascending: false }).range(0, 4999),
      supabase.from("children").select("id,vocab_settings"),
      supabase.from("test_runs").select("*").gte("started_at", since).order("started_at", { ascending: false }).range(0, 1999),
      supabase.from("study_tests").select("*").eq("subject", lang).is("deleted_at", null).order("created_at", { ascending: false }),
      supabase.from("vocab_sentences").select("id,deck_id,fr,de,sort").is("deleted_at", null).order("sort").range(0, 9999),
    ]);
    const e = d.error || c.error || p.error || s.error || ss.error || ch.error || tr.error || st.error || sn.error;
    if (e) return setErr(errorText(e));
    setDecks((d.data ?? []) as Deck[]);
    setCards((c.data ?? []) as Card[]);
    setProg((p.data ?? []) as Prog[]);
    setStudy((s.data ?? []) as Study[]);
    setSess((ss.data ?? []) as Sess[]);
    const frTests = new Set(((st.data ?? []) as STest[]).map((x) => x.id));
    setRuns(((tr.data ?? []) as TRun[]).filter((r) => frTests.has(r.test_id)));
    setTests((st.data ?? []) as STest[]);
    const cnt: Record<string, number> = {};
    for (const x of (sn.data ?? []) as Sent[]) cnt[x.deck_id] = (cnt[x.deck_id] ?? 0) + 1;
    setSentN(cnt);
    setSents((sn.data ?? []) as Sent[]);
    setSets(Object.fromEntries(((ch.data ?? []) as { id: string; vocab_settings: VSet }[]).map((x) => [x.id, x.vocab_settings])));
  }, [lang]);
  useEffect(() => { load(); }, [load]);

  const kids = fam.visibleChildren;
  const nameOf = (id: string | null) => (id ? fam.children.find((c) => c.id === id)?.name ?? "Çocuk" : "Sen");
  const progOf = useMemo(() => {
    const m = new Map<string, Prog>();
    for (const p of prog) m.set(`${p.child_id}|${p.card_id}`, p);
    return m;
  }, [prog]);
  const cardOf = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const stat = (childId: string, list: Card[]) => {
    let n = 0, l = 0, k = 0, h = 0;
    for (const c of list) {
      const p = progOf.get(`${childId}|${c.id}`);
      const b = p?.box ?? 0;
      if (b === 0) n++; else if (b >= 4) k++; else l++;
      if (p && p.wrong_count > 0 && (p.box <= 2 || p.wrong_count >= p.right_count)) h++;
    }
    return { n, l, k, h };
  };
  // Önce kitap üniteleri (ünite sırasıyla), sonra çocukların / senin eklediğin desteler
  const ordered = useMemo(() => [...decks].sort((a, b) =>
    Number(!a.book) - Number(!b.book) || (a.book ?? "").localeCompare(b.book ?? "") || (a.unit_no ?? 99) - (b.unit_no ?? 99) || a.name.localeCompare(b.name, "tr")), [decks]);
  const secTitle = (testId: string, k: number) => tests.find((x) => x.id === testId)?.sections?.[k]?.title ?? "";
  const short = (d: Deck) => (d.book && d.name.startsWith(`${d.book} · `) ? d.name.slice(d.book.length + 3) : d.name);

  async function addDeck() {
    if (!newName.trim() || !fam.family) return;
    const { error } = await supabase.from("vocab_decks").insert({ family_id: fam.family.id, name: newName.trim(), subject: lang });
    if (error) return setErr(errorText(error));
    setNewName("");
    load();
  }
  async function saveSet(childId: string, patch: Partial<VSet>) {
    const next = { ...(sets[childId] ?? { direction: "fr_de", daily_goal: 20, allow_closed: true }), ...patch };
    setSets({ ...sets, [childId]: next });
    const { error } = await supabase.from("children").update({ vocab_settings: next }).eq("id", childId);
    if (error) setErr(errorText(error));
  }
  async function deleteTest(t: STest) {
    if (!confirm(`"${t.name}" testi silinsin mi? Bu teste bağlı görevler test olmadan kalır.`)) return;
    const { error } = await supabase.from("study_tests").update({ deleted_at: new Date().toISOString() }).eq("id", t.id);
    if (error) return setErr(errorText(error));
    load();
  }

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Berlin" });
  const from = period === "today" ? today : new Date(Date.now() - (Number(period) - 1) * 864e5).toLocaleDateString("en-CA", { timeZone: "Europe/Berlin" });
  const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("tr-TR", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
  const testName = (id: string) => tests.find((t) => t.id === id)?.name ?? "Test";
  const qText = (id: string) => { const c = cardOf.get(id); return c ? `${c.fr} – ${c.de}` : null; };

  return (
    <div className="stack">
      <header className="page-head"><Link to="/lessons" className="icon-btn" aria-label="Geri"><Icon name="back" /></Link><h1>{L.flag} {L.name}</h1><span /></header>
      <div className="seg-tabs">
        <button className={tab === "decks" ? "on" : ""} onClick={() => setTab("decks")}>Üniteler ve desteler</button>
        <button className={tab === "tests" ? "on" : ""} onClick={() => setTab("tests")}>Testler</button>
      </div>
      <ReportsBanner subject={lang} />
      <LocksBanner subject={lang} />
      {err && <p className="error">{err}</p>}

      {tab === "report" && <>
        <ChildChips />
        <div className="report-seg" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
          {([["today", "Bugün"], ["7", "7 gün"], ["30", "30 gün"]] as const).map(([k, l]) => (
            <button key={k} className={period === k ? "on" : ""} onClick={() => setPeriod(k)}>{l}</button>
          ))}
        </div>
        {kids.map((ch) => {
          const ss = sess.filter((s) => s.child_id === ch.id && s.day >= from);
          const sum = (list: Sess[]) => ({ min: Math.round(list.reduce((a, s) => a + s.seconds, 0) / 60), q: list.reduce((a, s) => a + s.cards, 0), r: list.reduce((a, s) => a + s.known, 0), w: list.reduce((a, s) => a + s.unknown, 0) });
          const all = sum(ss), self = sum(ss.filter((s) => !["task", "test"].includes(s.source ?? "self"))), task = sum(ss.filter((s) => s.source === "task" || s.source === "test"));
          const tr = runs.filter((r) => r.child_id === ch.id && (r.finished_at ?? r.started_at ?? "").slice(0, 10) >= from);
          const hard = prog
            .filter((p) => p.child_id === ch.id && p.wrong_count > 0)
            .sort((a, b) => b.wrong_count - a.wrong_count || a.box - b.box)
            .slice(0, 12)
            .map((p) => ({ p, c: cardOf.get(p.card_id) }))
            .filter((x) => x.c);
          const vs = sets[ch.id] ?? { direction: "fr_de", daily_goal: 20, allow_closed: true };
          return (
            <section className="card stack" key={ch.id}>
              <h2><span className="dot" style={{ background: ch.color }} /> {ch.name}</h2>
              <div className="report-stats">
                <div><b>{all.min} dk</b><span>çalıştı</span></div>
                <div><b>{all.q}</b><span>soru</span></div>
                <div><b className="good-text">✓ {all.r}</b><span>doğru</span></div>
                <div><b className="danger-text">✗ {all.w}</b><span>yanlış</span></div>
              </div>
              <div className="split-stats">
                <div><span className="muted tiny">Kendi çalışması</span><b>{self.min} dk · {self.q} soru</b><span>✓ {self.r} · ✗ {self.w}</span></div>
                <div><span className="muted tiny">📝 Görev testleri</span><b>{task.min} dk · {task.q} soru</b><span>✓ {task.r} · ✗ {task.w}</span></div>
              </div>

              {(() => {
                const line = (d: Deck) => {
                  const list = cards.filter((c) => c.deck_id === d.id);
                  if (!list.length) return null;
                  const st = stat(ch.id, list);
                  return (
                    <div key={d.id} className="unit-line clickable" onClick={() => setUnitOpen({ deck: d, child: ch.id })}>
                      <span className="unit-name">{short(d)}</span>
                      <span className="unit-num">%{Math.round(list.reduce((a, c) => a + Math.min(5, progOf.get(`${ch.id}|${c.id}`)?.box ?? 0), 0) * 20 / list.length)} · ✓ {st.k}/{list.length}{st.l ? ` · ${st.l} çalışılıyor` : ""}{st.h ? ` · ${st.h} zor` : ""}</span>
                      <span className="unit-bar">
                        <i style={{ width: `${(st.k * 100) / list.length}%`, background: "var(--good, #3fb950)" }} />
                        <i style={{ width: `${(st.l * 100) / list.length}%`, background: "var(--warn, #f2b134)" }} />
                      </span>
                    </div>
                  );
                };
                const book = ordered.filter((d) => d.book);
                const own = ordered.filter((d) => !d.book && study.some((s) => s.child_id === ch.id && s.deck_id === d.id));
                return <>
                  {book.length > 0 && <div><b className="small">📘 {book[0].book}</b><div className="unit-list">{book.map(line)}</div></div>}
                  {own.length > 0 && (
                    <details>
                      <summary className="small"><b>Kendi desteleri ({own.length})</b></summary>
                      <div className="unit-list" style={{ marginTop: 8 }}>{own.map(line)}</div>
                    </details>
                  )}
                  <span className="muted tiny">%: ünite hakimiyeti (her kelimenin öğrenme seviyesine göre) · yeşil: öğrenildi · sarı: çalışılıyor · zor: sık yanlış yaptığı. Kelimeleri ve cümleleri görmek için üniteye dokun.</span>
                </>;
              })()}

              {tr.length > 0 && (
                <div>
                  <b className="small">📝 Testler</b>
                  <ul className="plain-list small">
                    {tr.map((r) => (
                      <li key={r.id}>
                        {fmt(r.finished_at ?? r.started_at)} · <b>{testName(r.test_id)}</b>{r.attempt > 1 ? ` (${r.attempt}. deneme)` : ""} ·{" "}
                        {r.status === "started" ? <span className="muted">başladı, bitmedi</span> : r.max_score != null ? <>
                          <b>{n1(r.score)}/{n1(r.max_score)} puan</b>{r.grade ? <> · <b>not {r.grade}</b></> : null} · {r.needs_review
                            ? <button className="btn small primary" onClick={() => setReview(r)}>✍️ Yazmayı puanla</button>
                            : <span className="good-text">+{r.earned_minutes ?? 0} dk</span>}
                          {r.seconds ? ` · ${Math.round(r.seconds / 60)} dk sürdü` : ""}
                          {r.section_scores && <><br /><span className="muted tiny">{Object.entries(r.section_scores).map(([k, v]) => `${String.fromCharCode(65 + Number(k))} · ${secTitle(r.test_id, Number(k))} ${n1(v.score)}/${n1(v.max)}`).join(" · ")}</span></>}
                          {!r.needs_review && r.items?.some((it) => it.method === "writing") && <> <button className="btn ghost small" onClick={() => setReview(r)}>Yazmayı gör</button></>}
                        </> : <>
                          {r.correct}/{r.questions} (%{Math.round((r.correct * 100) / Math.max(1, r.questions))}) · {r.passed ? <span className="good-text">+{r.earned_minutes ?? 0} dk</span> : <span className="danger-text">geçemedi</span>}
                          {r.seconds ? ` · ${Math.round(r.seconds / 60)} dk sürdü` : ""}
                          {r.breakdown && Object.keys(r.breakdown).length > 0 && <><br /><span className="muted tiny">{Object.entries(r.breakdown).map(([k, v]) => `${CAT[k] ?? k} ${v.good}/${v.n}`).join(" · ")}</span></>}
                        </>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {ss.length > 0 && (
                <div>
                  <b className="small">Çalışmalar</b>
                  <ul className="plain-list small">
                    {ss.slice(0, 12).map((d, i) => {
                      const wr = (d.wrong_cards ?? []).map(qText).filter(Boolean).slice(0, 6);
                      return (
                        <li key={i}>
                          {fmt(d.started_at) || d.day} · {d.source === "task" || d.source === "test" ? <b>📝 Görev testi</b> : SRC_LABEL[d.source ?? "self"] ?? "Kendi"} · {METHOD[d.method ?? "flip"] ?? d.method} {d.direction ? DIRS[d.direction] ?? "" : ""}
                          {" · "}{d.cards} soru · ✓ {d.known} (%{Math.round((d.known * 100) / Math.max(1, d.cards))}) · ✗ {d.unknown} · {Math.round(d.seconds / 60)} dk
                          {wr.length > 0 && <span className="muted"> · yanlış: {wr.join(", ")}</span>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {!ss.length && !tr.length && <p className="muted small">Bu dönemde çalışma yok.</p>}

              {hard.length > 0 && (
                <div>
                  <b className="small">En çok zorlandığı kelimeler</b>
                  <div className="vocab-hard">{hard.map(({ p, c }) => <span key={p.card_id}>{c!.fr} – {c!.de} <em>✗{p.wrong_count} ✓{p.right_count}</em></span>)}</div>
                </div>
              )}
              <details className="section-collapse-card">
                <summary className="section-collapse-head"><span>Ayarlar</span><span className="collapse-arrow" aria-hidden="true" /></summary>
                <div className="stack">
                  <label className="field"><span>Günlük tekrar hedefi (kart)</span>
                    <input type="number" min={5} max={200} step={5} value={vs.daily_goal} onChange={(e) => saveSet(ch.id, { daily_goal: Math.max(5, Math.min(200, Number(e.target.value) || 20)) })} />
                  </label>
                  <label className="check"><input type="checkbox" checked={vs.allow_closed} onChange={(e) => saveSet(ch.id, { allow_closed: e.target.checked })} /> Kapalı saatlerde de açık olsun</label>
                </div>
              </details>
            </section>
          );
        })}
      </>}

      {unitOpen && (
        <UnitSheet deck={unitOpen.deck} title={short(unitOpen.deck)} cards={cards.filter((c) => c.deck_id === unitOpen.deck.id)} sents={sents.filter((x) => x.deck_id === unitOpen.deck.id)}
          child={unitOpen.child ? fam.children.find((c) => c.id === unitOpen.child) ?? null : null}
          prog={(cid) => (unitOpen.child ? progOf.get(`${unitOpen.child}|${cid}`) : undefined)} onClose={() => setUnitOpen(null)} />
      )}

      {review && <ReviewSheet run={review} test={tests.find((x) => x.id === review.test_id)} child={nameOf(review.child_id)} onClose={() => setReview(null)} onDone={() => { setReview(null); load(); }} onErr={setErr} />}

      {tab === "tests" && <>
        <section className="card stack">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <h2>Testler</h2>
            <button className="btn primary" onClick={() => setEditTest(newTest(fam.family?.id ?? "", null))}>+ Test oluştur</button>
          </div>
          <p className="muted small">Oluşturduğun testi görev eklerken "Görev türü: 📝 Ders · test" seçip adından seçersin. Her gün test kuralından yeni sorular üretilir.</p>
          {!tests.length && <p className="muted">Henüz test yok.</p>}
          {tests.map((t) => {
            const school = (t.kind ?? "practice") !== "practice";
            const total = school ? (t.sections ?? []).reduce((a, x) => a + (Number(x.count) || 0), 0) : Object.values(t.methods ?? {}).reduce((a, n) => a + (Number(n) || 0), 0);
            const pts = (t.sections ?? []).reduce((a, x) => a + (Number(x.points) || 0), 0);
            const used = runs.filter((r) => r.test_id === t.id && r.status === "done");
            return (
              <div key={t.id} className="vocab-deck">
                <div className="vocab-deck-head" style={{ cursor: "default" }}>
                  <span className="grow">
                    <b>{school ? (t.kind === "school_exam" ? "🎓 " : "🏫 ") : ""}{t.name}</b>
                    <span className="muted small"> · {SUBJECTS[t.subject] ?? t.subject} · {total} soru · {school
                      ? `${n1(pts)} puan${t.time_limit_min ? ` · ⏱ ${t.time_limit_min} dk` : ""} · ${(t.sections ?? []).map((x) => x.title || SEC_TYPE[x.type]).join(", ")}`
                      : Object.entries(t.methods ?? {}).filter(([, n]) => Number(n) > 0).map(([m, n]) => `${METHOD[m] ?? m} ${n}`).join(", ")}</span>
                    <br />
                    <span className="muted tiny">
                      {t.deck_ids.length === 0 ? "🧠 Çalıştığı tüm üniteler" : t.deck_ids.map((id) => decks.find((d) => d.id === id)).filter(Boolean).map((d) => short(d!).split(" · ")[0]).join(", ")} · {SOURCE[t.source] ?? t.source}
                      {" · "}{t.reward_mode === "grade" ? `nota göre (${Object.entries(t.reward_by_grade ?? {}).map(([g, m]) => `${g}→${m}`).join(", ")} dk)` : t.reward_mode === "bar" ? (school ? `not ${t.pass_grade ?? 3} ve üstü → ${t.reward_minutes} dk` : `baraj %${t.pass_pct} → ${t.reward_minutes} dk`) : school ? `puan oranında (en fazla ${t.reward_minutes} dk)` : `soru başına (en fazla ${t.reward_minutes} dk)`} · {t.attempts} hak
                      {used.length ? ` · ${used.length} kez yapıldı` : ""}
                    </span>
                  </span>
                  <button className="btn ghost small" onClick={() => setEditTest({ ...t })}>Düzenle</button>
                  <button className="btn ghost small danger-text" onClick={() => deleteTest(t)}>Sil</button>
                </div>
              </div>
            );
          })}
        </section>
        {editTest && <TestEditor t={editTest} decks={ordered} cards={cards} sentN={sentN} short={short} onClose={() => setEditTest(null)} onSaved={() => { setEditTest(null); load(); }} onErr={setErr} />}
      </>}

      {tab === "decks" && <section className="card stack">
        <h2>Üniteler ve desteler</h2>
        <div className="row gap-xs">
          <input className="grow" placeholder="Yeni deste adı" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button className="btn primary" disabled={!newName.trim()} onClick={addDeck}>Oluştur</button>
        </div>
        {decks.length === 0 && <p className="muted">Henüz deste yok.</p>}
        {ordered.map((d) => (
          <DeckBox key={d.id} deck={d} cards={cards.filter((c) => c.deck_id === d.id)} open={open === d.id} onToggle={() => setOpen(open === d.id ? null : d.id)}
            by={d.book ? `${sentN[d.id] ?? 0} cümle · kitap` : `${nameOf(d.created_by_child)} ekledi`} kids={fam.children} study={study} stat={stat} familyId={fam.family?.id ?? ""} onChange={load} onErr={setErr}
            onShow={() => setUnitOpen({ deck: d, child: fam.selectedChildId !== "all" ? fam.selectedChildId : null })} />
        ))}
      </section>}
    </div>
  );
}

function newTest(familyId: string, kind: string | null): STest {
  const base: STest = { id: "", family_id: familyId, name: "", subject: L.code, deck_ids: [], source: "smart", mix: { ...SMART_DEF, adaptive: true, auto_methods: false }, methods: { quiz: 10 }, direction: "mixed", reward_minutes: 20, reward_mode: "per", pass_pct: 80, attempts: 1, kind: kind ?? "" };
  if (kind && kind !== "practice") {
    const tp = TEMPLATES[kind];
    return { ...base, sections: tp.sections.map((x) => ({ ...x })), time_limit_min: tp.time, grade_scale: DEF_SCALE, pass_grade: 3, reward_mode: "grade",
      reward_by_grade: { "1": 45, "2": 35, "3": 25, "4": 15, "5": 0, "6": 0 }, reward_minutes: 45, methods: {} };
  }
  return base;
}

function TestEditor(props: { t: STest; decks: Deck[]; cards: Card[]; sentN: Record<string, number>; short: (d: Deck) => string; onClose: () => void; onSaved: () => void; onErr: (e: string) => void }) {
  useBackClose(props.onClose);
  const [t, setT] = useState<STest>(props.t);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof STest>(k: K, v: STest[K]) => setT((x) => ({ ...x, [k]: v }));
  const mix = (t.mix ?? {}) as Record<string, unknown>;
  const picked = new Set(((mix.cards as string[] | undefined) ?? []));
  const unitCards = props.cards.filter((c) => t.deck_ids.includes(c.deck_id));
  const sentences = t.deck_ids.reduce((a, id) => a + (props.sentN[id] ?? 0), 0);
  const kind = t.kind || "";
  const school = kind === "school_test" || kind === "school_exam";
  const secs = t.sections ?? [];
  const total = school ? secs.reduce((a, x) => a + (Number(x.count) || 0), 0) : Object.values(t.methods).reduce((a, n) => a + (Number(n) || 0), 0);
  const points = secs.reduce((a, x) => a + (Number(x.points) || 0), 0);
  const scale = t.grade_scale?.length ? t.grade_scale : DEF_SCALE;
  const hasWords = !school || secs.some((x) => x.type === "words");
  function chooseKind(k: string) {
    const fresh = newTest(t.family_id, k);
    setT((x) => ({ ...fresh, id: x.id, name: x.name, deck_ids: x.deck_ids, attempts: x.attempts, source: x.source, mix: x.mix }));
  }
  function setSec(i: number, patch: Partial<Sec>) { setT((x) => ({ ...x, sections: (x.sections ?? []).map((y, j) => (j === i ? { ...y, ...patch } : y)) })); }
  function setScale(grade: number, min: number) { setT((x) => ({ ...x, grade_scale: (x.grade_scale?.length ? x.grade_scale : DEF_SCALE).map((e) => (e.grade === grade ? { ...e, min } : e)) })); }
  const mixSum = ["hard", "new", "easy", "random"].reduce((a, k) => a + (Number(mix[k]) || 0), 0);
  function setMethod(m: string, n: number) { setT((x) => ({ ...x, methods: { ...x.methods, [m]: Math.max(0, Math.min(100, n)) } })); }
  function setMix(k: string, n: number) { setT((x) => ({ ...x, mix: { ...((x.mix ?? {}) as object), [k]: Math.max(0, Math.min(100, n)) } })); }
  function togglePick(id: string) {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id); else next.add(id);
    setT((x) => ({ ...x, mix: { cards: [...next] } }));
  }
  async function save() {
    if (!t.name.trim()) return props.onErr("Test adı yaz.");
    if (!t.deck_ids.length && t.source === "pick") return props.onErr("Tek tek seçim için ünite seç.");
    if (!kind) return props.onErr("Test türünü seç.");
    if (total < 1) return props.onErr(school ? "En az bir bölüm ekle." : "En az bir test şeklinde soru sayısı gir.");
    if (t.source === "pick" && !picked.size) return props.onErr("Tek tek seçimde en az bir kelime seç.");
    setBusy(true);
    const methods = Object.fromEntries(Object.entries(t.methods).filter(([, n]) => Number(n) > 0));
    const cleanMix = t.source === "pick" ? { cards: [...picked] } : t.source === "smart"
      ? { ...Object.fromEntries(SMART_KEYS.map((k) => [k, Number(mix[k]) || 0])), adaptive: mix.adaptive !== false, auto_methods: mix.auto_methods === true, progressive: mix.progressive === true }
      : mixSum > 0 ? Object.fromEntries(["hard", "new", "easy", "random"].filter((k) => Number(mix[k]) > 0).map((k) => [k, Number(mix[k])])) : null;
    const row: Record<string, unknown> = {
      family_id: t.family_id, name: t.name.trim(), subject: t.subject, deck_ids: t.deck_ids, source: t.source, mix: { ...(cleanMix ?? {}), ...gatePick(mix) }, methods: school ? {} : methods,
      direction: t.direction, reward_minutes: Math.max(1, Math.min(600, Number(t.reward_minutes) || 1)), reward_mode: t.reward_mode,
      pass_pct: Math.max(1, Math.min(100, Number(t.pass_pct) || 80)), attempts: Math.max(1, Math.min(10, Number(t.attempts) || 1)),
      kind, ...(school ? {
        sections: secs.filter((x) => Number(x.count) > 0).map((x) => ({ type: x.type, count: Number(x.count), points: Number(x.points) || Number(x.count), title: x.title.trim() || SEC_TYPE[x.type] })),
        time_limit_min: Number(t.time_limit_min) || null, grade_scale: scale, pass_grade: Number(t.pass_grade) || 3,
        reward_by_grade: t.reward_mode === "grade" ? t.reward_by_grade ?? {} : null,
      } : { sections: null, time_limit_min: null }),
    };
    const { error } = t.id ? await supabase.from("study_tests").update(row).eq("id", t.id) : await supabase.from("study_tests").insert(row);
    setBusy(false);
    if (error) return props.onErr(errorText(error));
    props.onSaved();
  }
  return createPortal(
    <div className="sheet-backdrop" onClick={props.onClose}>
      <div className="sheet stack" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "92vh", overflowY: "auto" }}>
        <h2>{t.id ? "Testi düzenle" : "Test oluştur"}</h2>
        <label className="field"><span>Test adı</span><input value={t.name} onChange={(e) => set("name", e.target.value)} placeholder="Ünite 1 tekrar testi" /></label>
        <div className="field"><span>Test türü</span>
          <div className="chips">
            {Object.entries(KIND).map(([k, l]) => <button key={k} type="button" className={`chip-btn ${kind === k ? "on" : ""}`} onClick={() => chooseKind(k)}>{l}</button>)}
          </div>
          <span className="muted tiny">{kind === "practice" ? "Kelime alıştırması: yöntem ve soru sayısı seçersin, doğru başına süre ya da baraj."
            : kind === "school_test" ? "Okuldaki kısa test gibi: ~20 dk, bölümler ve puanlar, sonunda 1–6 not. Her denemede yeni sorular."
            : kind === "school_exam" ? "Okuldaki sınav gibi (Interrogation): ~45 dk, gramer + kelime + çeviri + yazma + okuma, 1–6 not. Yazmayı sen puanlarsın."
            : "Önce türü seç."}</span>
        </div>
        {!kind ? null : <>

        <div className="field"><span>1 · Üniteler (birden fazla seçebilirsin)</span>
          {(() => {
            const chip = (d: Deck) => (
              <button key={d.id} type="button" className={`chip-btn ${t.deck_ids.includes(d.id) ? "on" : ""}`}
                onClick={() => set("deck_ids", t.deck_ids.includes(d.id) ? t.deck_ids.filter((x) => x !== d.id) : [...t.deck_ids, d.id])}>
                {d.book ? props.short(d).split(" · ")[0] : d.name}
              </button>
            );
            const book = props.decks.filter((d) => d.book);
            const own = props.decks.filter((d) => !d.book);
            const auto = t.deck_ids.length === 0;
            return <>
              <div className="chips">
                <button type="button" className={`chip-btn ${auto ? "on" : ""}`} onClick={() => set("deck_ids", [])}>🧠 Çalıştığı tüm üniteler (otomatik)</button>
              </div>
              <span className="muted tiny">{auto
                ? "Ünite seçmezsen her test, çocuğun o güne kadar çalıştığı kitap ünitelerinden hazırlanır; yeni üniteye geçtikçe test de kendiliğinden genişler."
                : "Ya da sadece şu üniteler:"}</span>
              {book.length > 0 && <span className="muted tiny">📘 {book[0].book}</span>}
              <div className="chips">{book.map(chip)}</div>
              {own.length > 0 && <span className="muted tiny">Eklenen kelime grupları</span>}
              {own.length > 0 && <div className="chips">{own.map(chip)}</div>}
            </>;
          })()}
          {t.deck_ids.length > 0 && <span className="muted tiny">{unitCards.length} kelime · {sentences} cümle</span>}
        </div>

        {hasWords && <div className="field"><span>2 · Kelimeler{school ? " (kelime bölümü için)" : ""}</span>
          <div className="chips">
            {Object.entries(SOURCE).map(([k, l]) => (
              <button key={k} type="button" className={`chip-btn ${t.source === k ? "on" : ""}`} onClick={() => setT((x) => ({ ...x, source: k, mix: k === "pick" ? { cards: [] } : k === "smart" ? { ...SMART_DEF, adaptive: true, auto_methods: false } : x.source === "pick" || x.source === "smart" ? null : x.mix }))}>{l}</button>
            ))}
          </div>
          <span className="muted tiny">{SOURCE_HELP[t.source]}</span>
          {t.source === "pick" && (
            <div className="vocab-cards" style={{ maxHeight: 260, overflowY: "auto" }}>
              {unitCards.map((c) => (
                <label key={c.id} className="check small"><input type="checkbox" checked={picked.has(c.id)} onChange={() => togglePick(c.id)} /> {c.fr} – {c.de}</label>
              ))}
              {!unitCards.length && <span className="muted tiny">Önce ünite seç.</span>}
            </div>
          )}
        </div>}

        {school && <div className="field"><span>3 · Bölümler ve puanlar <Info>Her bölümden kaç soru geleceğini ve bölümün toplam puanını yaz. Sorular seçtiğin ünitelerin soru bankasından her denemede rastgele seçilir.</Info></span>
          {secs.map((x, i) => (
            <div key={i} className="stack" style={{ gap: 4, borderBottom: "1px solid var(--line)", paddingBottom: 6 }}>
              <div className="row gap-xs" style={{ alignItems: "center" }}>
                <b className="small">{String.fromCharCode(65 + i)}</b>
                <input className="grow" value={x.title} onChange={(e) => setSec(i, { title: e.target.value })} placeholder={SEC_TYPE[x.type]} />
                <select value={x.type} onChange={(e) => setSec(i, { type: e.target.value })}>
                  {Object.entries(SEC_TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <button type="button" className="btn ghost small danger-text" onClick={() => setT((y) => ({ ...y, sections: secs.filter((_, j) => j !== i) }))}>✕</button>
              </div>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <MinuteStepper value={Number(x.count) || 0} onChange={(v) => setSec(i, { count: v })} min={0} max={40} unit="soru" label="Soru" />
                <MinuteStepper value={Number(x.points) || 0} onChange={(v) => setSec(i, { points: v })} min={0} max={100} unit="puan" label="Puan" />
              </div>
            </div>
          ))}
          <div className="row gap-xs">
            <button type="button" className="btn ghost small" onClick={() => setT((y) => ({ ...y, sections: [...secs, { type: "conj", count: 4, points: 4, title: "" }] }))}>+ Bölüm ekle</button>
            <button type="button" className="btn ghost small" onClick={() => setT((y) => ({ ...y, sections: TEMPLATES[kind].sections.map((z) => ({ ...z })) }))}>Örnek düzene dön</button>
          </div>
          <span className="muted tiny">Toplam {total} soru · {n1(points)} puan. Okuma ve yazma 1 soru = 1 metin. Bankada yeterli soru yoksa daha az gelir.</span>
        </div>}

        {school && <div className="field"><span>4 · Süre ve not ölçeği</span>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="small">Süre sınırı (0 = yok)</span>
            <MinuteStepper value={Number(t.time_limit_min) || 0} onChange={(v) => set("time_limit_min", v)} min={0} max={120} step={5} unit="dk" label="Süre sınırı" />
          </div>
          <span className="muted tiny">Süre dolunca cevapladıkları teslim edilir.</span>
          {scale.filter((e) => e.grade < 6).map((e) => (
            <div key={e.grade} className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <span className="small">Not {e.grade} için en az</span>
              <MinuteStepper value={Number(e.min) || 0} onChange={(v) => setScale(e.grade, v)} min={0} max={100} step={0.5} unit="%" label={`Not ${e.grade}`} />
            </div>
          ))}
          <span className="muted tiny">Altı → 6. Örnek: {n1(points)} puanda not 1 için {n1((points * (scale[0]?.min ?? 87.5)) / 100)} puan.</span>
        </div>}

        {!school && <div className="field"><span>3 · Test şekilleri ve soru sayısı</span>
          {Object.entries(METHOD).filter(([m]) => m !== "test").map(([m, l]) => (
            <div key={m} className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span className="small">{l}{(m === "build" || m === "sentence") ? <span className="muted tiny"> · kitap cümleleri</span> : null}</span>
              <MinuteStepper value={Number(t.methods[m]) || 0} onChange={(v) => setMethod(m, v)} min={0} max={100} unit="soru" label={l} />
            </div>
          ))}
          <span className="muted tiny">Toplam {total} soru. Eşleştir: her 5 kelime bir ekranda.</span>
        </div>}

        {hasWords && t.source === "smart" && (() => {
          const sum = SMART_KEYS.reduce((a, k) => a + (Number(mix[k]) || 0), 0);
          return (
            <div className="field"><span>4 · Akıllı oranlar (%) <Info>Kelime sorularının hangi gruptan ne oranda geleceği. Toplam 100 olmalı; değilse oranlara göre ölçeklenir.</Info></span>
              {SMART_KEYS.map((k) => (
                <div key={k} className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                  <span className="small">{CAT[k]}</span>
                  <MinuteStepper value={Number(mix[k]) || 0} onChange={(v) => setMix(k, v)} min={0} max={100} step={5} unit="%" label={CAT[k]} />
                </div>
              ))}
              <span className={`tiny ${sum === 100 ? "muted" : "danger-text"}`}>Toplam %{sum}</span>
              <label className="check"><input type="checkbox" checked={mix.adaptive !== false} onChange={(e) => setT((x) => ({ ...x, mix: { ...((x.mix ?? {}) as object), adaptive: e.target.checked } }))} /> Başarıya göre kendini ayarlasın <span className="muted tiny">(son 14 gün %85 üstü → daha çok yeni/zor, %60 altı → daha çok tekrar)</span></label>
              <label className="check"><input type="checkbox" checked={mix.progressive === true} onChange={(e) => setT((x) => ({ ...x, mix: { ...((x.mix ?? {}) as object), progressive: e.target.checked } }))} /> 📈 Sıralı ilerle <span className="muted tiny">(seçilen üniteler tek havuz; yeni kelimeler kitap sırasıyla gelir, bildikçe sıradakiler eklenir)</span></label>
              <label className="check"><input type="checkbox" checked={mix.auto_methods === true} onChange={(e) => setT((x) => ({ ...x, mix: { ...((x.mix ?? {}) as object), auto_methods: e.target.checked } }))} /> Soru şeklini Orbit seçsin <span className="muted tiny">(yeni → eşleştir, zayıf → seçmeli, oturmuş → yaz; kelime soru sayısı 3. adımdaki toplamdır)</span></label>
            </div>
          );
        })()}
        {hasWords && t.source !== "pick" && t.source !== "smart" && <div className="field"><span>4 · Karışım (isteğe bağlı) <Info>Boş bırakırsan 2. adımdaki seçim kullanılır. Doldurursan kelime soruları bu oranla seçilir (ör. 5 zorlandığı, 10 yeni, 3 kolay).</Info></span>
          {([["hard", "Zorlandığı"], ["new", "Yeni"], ["easy", "Kolay (bildiği)"], ["random", "Karışık"]] as const).map(([k, l]) => (
            <div key={k} className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <span className="small">{l}</span>
              <MinuteStepper value={Number(mix[k]) || 0} onChange={(v) => setMix(k, v)} min={0} max={100} unit="kelime" label={l} />
            </div>
          ))}
          {mixSum > 0 && <button type="button" className="btn ghost small" onClick={() => set("mix", null)}>Karışımı temizle</button>}
        </div>}

        {!school && <div className="field"><span>Yön</span>
          <div className="chips">
            {Object.entries(dirLabels()).map(([k, l]) => <button key={k} type="button" className={`chip-btn ${t.direction === k ? "on" : ""}`} onClick={() => set("direction", k)}>{l}</button>)}
          </div>
        </div>}

        {school && <div className="field"><span>5 · Ödül</span>
          <div className="chips">
            <button type="button" className={`chip-btn ${t.reward_mode === "grade" ? "on" : ""}`} onClick={() => setT((x) => ({ ...x, reward_mode: "grade", reward_by_grade: x.reward_by_grade ?? { "1": 45, "2": 35, "3": 25, "4": 15, "5": 0, "6": 0 } }))}>Nota göre</button>
            <button type="button" className={`chip-btn ${t.reward_mode === "bar" ? "on" : ""}`} onClick={() => set("reward_mode", "bar")}>Gereken not</button>
            <button type="button" className={`chip-btn ${t.reward_mode === "per" ? "on" : ""}`} onClick={() => set("reward_mode", "per")}>Puan oranında</button>
          </div>
          {t.reward_mode === "grade" && [1, 2, 3, 4, 5, 6].map((g) => (
            <div key={g} className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <span className="small">Not {g}</span>
              <MinuteStepper value={Number(t.reward_by_grade?.[String(g)]) || 0} onChange={(v) => setT((x) => ({ ...x, reward_by_grade: { ...(x.reward_by_grade ?? {}), [String(g)]: v }, reward_minutes: Math.max(1, ...Object.values({ ...(x.reward_by_grade ?? {}), [String(g)]: v }).map(Number)) }))} min={0} max={600} step={5} unit="dk" label={`Not ${g}`} />
            </div>
          ))}
          {t.reward_mode !== "grade" && <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="small">{t.reward_mode === "bar" ? "Geçerse kazanacağı süre" : "En fazla kazanacağı süre"}</span>
            <MinuteStepper value={Number(t.reward_minutes) || 1} onChange={(v) => set("reward_minutes", v)} min={1} max={600} unit="dk" label="Süre" />
          </div>}
          {t.reward_mode === "bar" && <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="small">En az not</span>
            <MinuteStepper value={Number(t.pass_grade) || 3} onChange={(v) => set("pass_grade", v)} min={1} max={6} unit="" label="En az not" />
          </div>}
          <span className="muted tiny">{t.reward_mode === "grade" ? "Aldığı nota göre bu süreyi kazanır." : t.reward_mode === "bar"
            ? `Not ${t.pass_grade ?? 3} veya daha iyi → ${t.reward_minutes} dk; altı → süre yok.` : `Örnek: %80 puan → ${Math.floor((Number(t.reward_minutes) || 0) * 0.8)} dk.`} Yazma bölümü varsa süre, sen puanladıktan sonra kesinleşir.</span>
        </div>}

        {!school && <div className="field"><span>5 · Ödül</span>
          <div className="chips">
            <button type="button" className={`chip-btn ${t.reward_mode === "per" ? "on" : ""}`} onClick={() => set("reward_mode", "per")}>Soru başına</button>
            <button type="button" className={`chip-btn ${t.reward_mode === "bar" ? "on" : ""}`} onClick={() => set("reward_mode", "bar")}>Barajı geçerse</button>
          </div>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="small">{t.reward_mode === "bar" ? "Geçerse kazanacağı süre" : "En fazla kazanacağı süre"}</span>
            <MinuteStepper value={Number(t.reward_minutes) || 1} onChange={(v) => set("reward_minutes", v)} min={1} max={600} unit="dk" label="Süre" />
          </div>
          {t.reward_mode === "bar" && <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="small">Baraj</span>
            <MinuteStepper value={Number(t.pass_pct) || 80} onChange={(v) => set("pass_pct", v)} min={10} max={100} step={5} unit="%" label="Baraj" />
          </div>}
          <span className="muted tiny">{t.reward_mode === "per"
            ? `Örnek: ${total || 20} soruda 15 doğru → ${Math.floor(((Number(t.reward_minutes) || 0) * 15) / Math.max(1, total || 20))} dk`
            : `%${t.pass_pct} ve üstü → ${t.reward_minutes} dk, altı → süre yok (görevin cezası varsa uygulanır)`}. Görevde bu süreyi değiştirebilirsin.</span>
        </div>}

        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <span className="small">Deneme hakkı</span>
          <MinuteStepper value={Number(t.attempts) || 1} onChange={(v) => set("attempts", v)} min={1} max={10} unit="kez" label="Deneme hakkı" />
          <GateRules mix={t.mix} onChange={(m) => set("mix", m)} />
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

function DeckBox(props: {
  deck: Deck; cards: Card[]; open: boolean; onToggle: () => void; by: string;
  kids: { id: string; name: string; color: string }[]; study: Study[];
  stat: (childId: string, list: Card[]) => { n: number; l: number; k: number; h: number };
  familyId: string; onChange: () => void; onErr: (e: string) => void; onShow: () => void;
}) {
  const { deck, cards, kids, study } = props;
  const [text, setText] = useState("");
  const [edit, setEdit] = useState<Card | null>(null);
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(() => parseLines(text), [text]);

  async function add() {
    if (busy) return;
    // Destede zaten olanları ve listedeki tekrarları atla (çift basmaya karşı düğme de kilitli)
    const key = (fr: string, de: string) => `${fr.trim().toLowerCase()}|${de.trim().toLowerCase()}`;
    const seen = new Set(cards.map((c) => key(c.fr, c.de)));
    const rows = parsed.filter((p) => { const k = key(p.fr, p.de); if (seen.has(k)) return false; seen.add(k); return true; })
      .map((p) => ({ deck_id: deck.id, family_id: props.familyId, fr: p.fr, de: p.de }));
    setText("");
    if (!rows.length) return;
    setBusy(true);
    const { error } = await supabase.from("vocab_cards").insert(rows);
    setBusy(false);
    if (error) return props.onErr(errorText(error));
    props.onChange();
  }
  async function toggleStudy(childId: string, on: boolean) {
    const q = on
      ? supabase.from("vocab_study").insert({ child_id: childId, deck_id: deck.id, family_id: props.familyId })
      : supabase.from("vocab_study").delete().eq("child_id", childId).eq("deck_id", deck.id);
    const { error } = await q;
    if (error) return props.onErr(errorText(error));
    props.onChange();
  }
  async function removeDeck() {
    if (!confirm(`"${deck.name}" destesi silinsin mi? (${cards.length} kart)`)) return;
    const { error } = await supabase.from("vocab_decks").update({ deleted_at: new Date().toISOString() }).eq("id", deck.id);
    if (error) return props.onErr(errorText(error));
    props.onChange();
  }
  async function saveCard(c: Card, del: boolean) {
    const q = del
      ? supabase.from("vocab_cards").update({ deleted_at: new Date().toISOString() }).eq("id", c.id)
      : supabase.from("vocab_cards").update({ fr: c.fr.trim(), de: c.de.trim(), example: c.example?.trim() || null }).eq("id", c.id);
    const { error } = await q;
    if (error) return props.onErr(errorText(error));
    setEdit(null);
    props.onChange();
  }

  return (
    <div className="vocab-deck">
      <button className="vocab-deck-head" onClick={props.onToggle}>
        <span className="grow"><b>{deck.name}</b><span className="muted small"> · {cards.length} kelime · {props.by}</span></span>
        <span className="muted small">{kids.filter((k) => study.some((s) => s.child_id === k.id && s.deck_id === deck.id)).map((k) => k.name).join(", ") || "kimse çalışmıyor"}</span>
      </button>
      {props.open && (
        <div className="stack">
          <div className="vocab-who">
            {kids.map((k) => {
              const on = study.some((s) => s.child_id === k.id && s.deck_id === deck.id);
              const st = props.stat(k.id, cards);
              return (
                <label key={k.id} className="check">
                  <input type="checkbox" checked={on} onChange={(e) => toggleStudy(k.id, e.target.checked)} />
                  <span className="dot" style={{ background: k.color }} /> {k.name} çalışsın
                  {on && <span className="muted tiny"> · öğrenildi {st.k}/{cards.length}</span>}
                </label>
              );
            })}
          </div>
          <label className="field">
            <span>Kelime ekle — her satıra: {L.name} - Almanca</span>
            <textarea rows={5} placeholder={L.code === "en" ? "the cat - die Katze\nthe dog - der Hund" : "le chat - die Katze\nle chien - der Hund"} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          {text.trim() && <p className="muted tiny">{parsed.length} kelime algılandı</p>}
          <div className="row gap-xs">
            <button className="btn primary" disabled={!parsed.length || busy} onClick={add}>{busy ? "Ekleniyor…" : "Ekle"}</button>
            <button className="btn ghost" onClick={props.onShow}>📖 Kelimeler ve cümleler</button>
            <button className="btn ghost danger-text" onClick={removeDeck}>Desteyi sil</button>
          </div>
          <div className="vocab-cards">
            {cards.map((c) => (
              <button key={c.id} className="vocab-card-row" onClick={() => setEdit({ ...c })}>
                <b>{c.fr}</b><span>{c.de}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {edit && createPortal(
        <div className="sheet-backdrop" onClick={() => setEdit(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>Kartı düzenle</h2>
            <label className="field"><span>{L.name}</span><input value={edit.fr} onChange={(e) => setEdit({ ...edit, fr: e.target.value })} /></label>
            <label className="field"><span>Almanca</span><input value={edit.de} onChange={(e) => setEdit({ ...edit, de: e.target.value })} /></label>
            <label className="field"><span>Örnek cümle (isteğe bağlı)</span><input value={edit.example ?? ""} onChange={(e) => setEdit({ ...edit, example: e.target.value })} /></label>
            <div className="row gap-xs">
              <button className="btn primary" disabled={!edit.fr.trim() || !edit.de.trim()} onClick={() => saveCard(edit, false)}>Kaydet</button>
              <button className="btn ghost danger-text" onClick={() => saveCard(edit, true)}>Sil</button>
              <button className="btn ghost" onClick={() => setEdit(null)}>Vazgeç</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

function UnitSheet(props: { deck: Deck; title: string; cards: Card[]; sents: Sent[]; child: { name: string } | null; prog: (cardId: string) => Prog | undefined; onClose: () => void }) {
  useBackClose(props.onClose);
  const [view, setView] = useState<"words" | "sents">("words");
  const [q, setQ] = useState("");
  const f = q.trim().toLowerCase();
  const words = props.cards.filter((c) => !f || c.fr.toLowerCase().includes(f) || c.de.toLowerCase().includes(f));
  const ss = props.sents.filter((x) => !f || x.fr.toLowerCase().includes(f) || x.de.toLowerCase().includes(f));
  const badge = (c: Card) => {
    const p = props.prog(c.id);
    if (!props.child) return null;
    if (!p || p.box === 0) return <span className="muted tiny">yeni</span>;
    const t = p.box >= 4 ? "✓ öğrenildi" : "çalışılıyor";
    return <span className={`tiny ${p.box >= 4 ? "good-text" : ""}`}>{t}{p.wrong_count ? <span className="danger-text"> · ✗{p.wrong_count}</span> : null}{p.right_count ? ` · ✓${p.right_count}` : ""}</span>;
  };
  return createPortal(
    <div className="sheet-backdrop" onClick={props.onClose}>
      <div className="sheet stack" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "90vh", overflowY: "auto" }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0 }}>{props.title}</h2>
          <button className="icon-btn" onClick={props.onClose} aria-label="Kapat">×</button>
        </div>
        {props.child && <span className="muted tiny">{props.child.name} için durum</span>}
        <div className="seg-tabs">
          <button className={view === "words" ? "on" : ""} onClick={() => setView("words")}>Kelimeler ({props.cards.length})</button>
          <button className={view === "sents" ? "on" : ""} onClick={() => setView("sents")}>Cümleler ({props.sents.length})</button>
        </div>
        <input placeholder="Ara…" value={q} onChange={(e) => setQ(e.target.value)} />
        {view === "words" ? (
          <div className="unit-words">
            {words.map((c) => (
              <div key={c.id} className="unit-word">
                <span><b>{c.fr}</b>{c.optional ? <span className="muted tiny"> · ek</span> : null}<br /><span className="muted small">{c.de}</span>{c.example ? <><br /><span className="muted tiny">„{c.example}“</span></> : null}</span>
                {badge(c)}
              </div>
            ))}
            {!words.length && <p className="muted small">Kelime yok.</p>}
          </div>
        ) : (
          <div className="unit-words">
            {ss.map((x) => (
              <div key={x.id} className="unit-word"><span><b>{x.fr}</b><br /><span className="muted small">{x.de}</span></span></div>
            ))}
            {!ss.length && <p className="muted small">Bu ünitede cümle yok.</p>}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** ✍️ Yazma bölümünü puanla: çocuğun metni + otomatik ön puan, ebeveyn puanı verir */
function ReviewSheet(props: { run: TRun; test?: STest; child: string; onClose: () => void; onDone: () => void; onErr: (e: string) => void }) {
  useBackClose(props.onClose);
  const items = (props.run.items ?? []).filter((it) => it.method === "writing");
  const ans = (i: number) => (props.run.answers ?? []).find((a) => a.i === i);
  const wmax = items.reduce((a, it) => a + (Number(it.points) || 0), 0);
  const auto = items.reduce((a, it) => a + (Number(ans(it.i)?.score) || 0) * (Number(it.points) || 0), 0);
  const [pts, setPts] = useState<number>(Math.round((props.run.review_points ?? auto) * 2) / 2);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const others = (Number(props.run.score) || 0) - (props.run.needs_review ? auto : Number(props.run.review_points ?? auto));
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
        <h2>✍️ Yazma · {props.child}</h2>
        <span className="muted small">{props.test?.name ?? ""} · diğer bölümler {n1(others)} / {n1((Number(props.run.max_score) || 0) - wmax)} puan</span>
        {items.map((it) => {
          const d = (it.data ?? {}) as { prompt?: string; checks?: { label: string; re: string }[]; min_words?: number };
          const text = ans(it.i)?.given ?? "";
          const words = text.trim() ? text.trim().split(/\s+/).length : 0;
          return (
            <div key={it.i} className="stack" style={{ gap: 6 }}>
              <b className="small">{d.prompt}</b>
              <div style={{ whiteSpace: "pre-wrap", background: "var(--surface2)", padding: 10, borderRadius: 10 }}>{text || <span className="muted">(boş)</span>}</div>
              <span className="muted tiny">{words} kelime{d.min_words ? ` (en az ${d.min_words})` : ""} · otomatik ön puan {n1((Number(ans(it.i)?.score) || 0) * (Number(it.points) || 0))} / {n1(it.points)}</span>
              {(d.checks ?? []).map((c, k) => {
                let ok = false;
                try { ok = new RegExp(c.re, "i").test(text); } catch { ok = false; }
                return <span key={k} className="tiny">{ok ? "✅" : "⬜"} {c.label}</span>;
              })}
            </div>
          );
        })}
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <span className="small">Yazma puanı</span>
          <MinuteStepper value={pts} onChange={(v) => setPts(Math.max(0, Math.min(wmax, v)))} min={0} max={wmax} step={0.5} unit={`/ ${n1(wmax)}`} label="Yazma puanı" />
        </div>
        <span className="muted tiny">Toplam {n1(others + pts)} / {n1(props.run.max_score)} puan. Kaydedince not ve süre hesaplanır.</span>
        <label className="field"><span>Not (isteğe bağlı)</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Güzel cümleler, aksanlara dikkat" /></label>
        <div className="row gap-xs">
          <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Kaydediliyor…" : "Puanı kaydet"}</button>
          <button className="btn ghost" onClick={props.onClose}>Kapat</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
