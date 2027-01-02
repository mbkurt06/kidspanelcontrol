import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { MathPara, MathSolution } from "../components/MathText";
import type { D } from "./data";
import { shuffle } from "./check";
import { Question, SWIPE, TYPE_LABEL, questionTitle, type QApi, type QItem, type Result } from "./Questions";
import type { TestApi, TestStart } from "./source";

/** Görev testi (Ders · test): Orbit'in test kuralları sunucuda; ekran Dersler tasarımında */
type Raw = { i: number; method: string; dir?: string; card?: string; sentence?: string; item?: string; data?: D; points?: number; sec?: number };
type Card = { id: string; fr: string; de: string; example?: string | null };
type Sent = { id: string; fr: string; de: string };
type TQ = { raw: Raw; q: QItem; title: string; kind: string };
type Ans = { i: number; method: string; dir: string | null; given: string | null; correct: boolean; score?: number; sec: number; card?: string; sentence?: string; item?: string };

const S = (v: unknown) => (v == null ? "" : String(v));
const tokens = (s: string) => s.replace(/([.,!?;:])/g, " $1").split(/\s+/).filter(Boolean);

export function TestRunner({ api, color, onBack, setBack }: { api: TestApi; color: (code: string) => string; onBack: () => void; setBack: (fn: (() => boolean) | null) => void }) {
  const { run = "" } = useParams();
  const [t, setT] = useState<TestStart | null>(null);
  const [err, setErr] = useState("");
  const [qs, setQs] = useState<TQ[]>([]);
  const [idx, setIdx] = useState(0);
  const [res, setRes] = useState<Result | null>(null);
  const [answers, setAnswers] = useState<Ans[]>([]);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(true);
  const [exitAsk, setExitAsk] = useState(false);
  const [exitMsg, setExitMsg] = useState("");
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [now, setNow] = useState(Date.now());
  const checkRef = useRef<(() => Result) | null>(null);
  const qStart = useRef(Date.now());
  const started = useRef(Date.now());
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.start(run).then(async (o) => {
      setT(o);
      const items = (o.items ?? []) as Raw[];
      const ids = [...new Set(items.flatMap((x) => [x.card, x.sentence].filter(Boolean) as string[]))];
      const v = ids.length ? await api.vocab(ids) : { cards: [], sentences: [] };
      const cards = new Map(v.cards.map((c: Card) => [c.id, c]));
      const sents = new Map(v.sentences.map((c: Sent) => [c.id, c]));
      const am = o.answer_mode === "mixed" || !o.answer_mode ? (Math.random() < 0.5 ? "mc" : "write") : o.answer_mode;
      const begriffPool = items.filter((x) => x.method === "begriff" && x.data).map((x) => x.data!);
      const built: TQ[] = [];
      for (const r of items) {
        const q = toQ(r, cards, sents, v.cards as Card[], am, begriffPool);
        if (q) built.push(q);
      }
      // yarım kalan deneme: cevaplananları atla
      const prog = (o.progress ?? []) as Ans[];
      setAnswers(prog);
      const done = new Set(prog.map((a) => a.i));
      const first = built.findIndex((x) => !done.has(x.raw.i));
      setQs(built);
      setIdx(first < 0 ? built.length : first);
      started.current = Date.now() - prog.reduce((a, x) => a + (x.sec || 0) * 1000, 0);
    }).catch((e) => setErr(String(e?.message ?? e)));
  }, [run]);

  // zaman sınırı
  const limitMs = t?.time_limit_min ? t.time_limit_min * 60000 : 0;
  const startedAt = t?.started_at ? Date.parse(t.started_at) : 0;
  const left = limitMs && startedAt ? Math.max(0, startedAt + limitMs - now) : 0;
  useEffect(() => { if (!limitMs) return; const h = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(h); }, [limitMs]);
  useEffect(() => { if (limitMs && startedAt && left === 0 && t && !result) finish(answers); }, [left === 0]);

  const school = !!t && (t.kind ?? "practice") !== "practice";
  const q = qs[idx];
  useEffect(() => { setRes(null); setReady(false); checkRef.current = null; setOpen(true); qStart.current = Date.now(); scroller.current?.scrollTo(0, 0); }, [idx, qs]);

  // geri tuşu: çıkış onayı
  useEffect(() => { setBack(() => { if (result) { onBack(); return true; } setExitAsk(true); return true; }); return () => setBack(null); }, [result]);

  const record = (r: Result, given: string | null = null) => {
    if (!q) return answers;
    const a: Ans = { i: q.raw.i, method: q.raw.method, dir: q.raw.dir ?? null, given, correct: r.f >= 0.999, sec: Math.round((Date.now() - qStart.current) / 1000),
      ...(school ? { score: Math.round(r.f * 100) / 100 } : {}),
      ...(q.raw.card ? { card: q.raw.card } : {}), ...(q.raw.sentence ? { sentence: q.raw.sentence } : {}), ...(q.raw.item ? { item: q.raw.item } : {}) };
    const next = [...answers.filter((x) => x.i !== a.i), a];
    setAnswers(next);
    if (t) api.progress(t.test_run_id, next);
    return next;
  };
  const qapi: QApi = useMemo(() => ({
    setCheck: (fn) => { checkRef.current = fn; setReady(!!fn); },
    finish: (r) => { const next = record(r, r.given ?? null); if (q && SWIPE.has(q.q.type)) go(next); else setRes(r); },
  }), [idx, qs, answers]);
  const go = (next: Ans[] = answers) => { if (idx + 1 >= qs.length) finish(next); else setIdx(idx + 1); };
  const doCheck = () => { const fn = checkRef.current; if (!fn) return; const r = fn(); const next = record(r, r.given ?? null); if (school) go(next); else setRes(r); };
  const finish = (all: Ans[]) => {
    if (!t || result) return;
    setIdx(qs.length);
    api.finish(t.test_run_id, Math.round((Date.now() - started.current) / 1000), all).then((o) => setResult(o ?? { error: true }));
  };
  const exit = async () => {
    if (!t) return onBack();
    const o = await api.exit(t.test_run_id);
    if (o.ok) onBack(); else setExitMsg("Çıkış hakkın kalmadı. Testi bitirmen gerekiyor.");
  };

  const sc = color(t?.subject ?? "fr");
  if (err) return <div className="lx-scroll nonav lx-pad" style={{ paddingTop: 40, display: "flex", flexDirection: "column", gap: 16 }}>
    {err.includes("study_lock") ? <>
      <span style={{ fontSize: 56 }}>🎯</span>
      <h2 className="lx-h2">Önce eksik konularını çalış</h2>
      <span className="lx-muted">Bu derste testlerin %50'nin altında kaldı. Eksik konuları çalışıp tekrar testini geçince testler yeniden açılır.</span>
      <button className="lx-btn" onClick={() => { location.hash = "#/learn"; }}>Eksiklerime git</button>
    </> : err.includes("need_study") ? <>
      <span style={{ fontSize: 56 }}>📚</span>
      <h2 className="lx-h2">Yeni konu çalışma zamanı</h2>
      <span className="lx-muted">Bu testteki soruların hepsini öğrendin. Yeni sorular için öğrenme yolunda yeni bir konu çalış.</span>
      <button className="lx-btn" onClick={() => { location.hash = "#/learn"; }}>Konu çalış</button>
    </> : <>
      <h2 className="lx-h2">Test açılamadı</h2>
      <span className="lx-muted">{err.includes("no_attempts") ? "Bu testin deneme hakkı bitti." : err.includes("closed") ? "Bu görev kapandı." : err.includes("locked") ? "Bu görev şu an kilitli." : "Bağlantıyı kontrol et."}</span>
    </>}
    <button className="lx-btn ghost" onClick={onBack}>Geri dön</button>
  </div>;
  if (!t) return <div className="lx-scroll nonav" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}><span className="lx-muted">Test hazırlanıyor…</span></div>;

  if (idx >= qs.length) {
    const o = result ?? {};
    const earned = Number(o.earned ?? 0); const pct = Number(o.pct ?? 0);
    const retest = !!t.retest;
    const good = retest ? pct >= 50 : school ? Number(o.grade) <= Number(o.pass_grade ?? 3) : !!o.passed;
    return (
      <div className="lx-scroll nonav lx-pad" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, textAlign: "center" }}>
        {!result ? <span className="lx-muted">Sonuç hesaplanıyor…</span> : <>
          <span style={{ width: 96, height: 96, borderRadius: 48, background: good ? "var(--good)" : "var(--warn)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44 }}>{good ? "🏆" : "💪"}</span>
          <h1 className="lx-h1">{retest ? (good ? "Kilit açıldı!" : "Biraz daha çalışalım") : good ? "Harika!" : "Bitti!"}</h1>
          <span className="lx-muted">{school ? `${o.score}/${o.max_score} puan · not ${o.grade}` : `${o.correct}/${o.questions} doğru · %${pct}`}</span>
          {!retest && earned > 0 && <span className="lx-chip" style={{ color: "var(--good)", fontSize: "1.1em" }}>+{earned} dk kazandın</span>}
          {retest && <span className="lx-muted">{good ? "Testlere yeniden devam edebilirsin." : "Eksik konuları bir kez daha çalış, sonra tekrar testini çöz."}</span>}
          {!retest && !!o.study_lock && <span className="lx-card" style={{ textAlign: "left", lineHeight: 1.45 }}>🎯 Bu derste bugün 2 test %50'nin altında kaldı. Önce <b>Eksiklerim</b>'deki konuları çalış; tekrar testini geçince testler açılır.</span>}
          {!!o.needs_review && <span className="lx-small lx-muted">Yazma soruları ebeveyn onayını bekliyor.</span>}
          {o.outcome === "approval" && <span className="lx-small" style={{ fontWeight: 800 }}>⏳ Kazandığın {String(o.earned)} dk ebeveyn onaylayınca eklenecek.</span>}
          {o.outcome === "retry" && <span className="lx-small lx-muted">Kalan deneme: {String(o.attempts_left)}</span>}
          <button className="lx-btn" style={{ width: "100%", marginTop: 8 }} onClick={() => { if (retest || o.study_lock) location.hash = "#/learn"; else onBack(); }}>{retest || o.study_lock ? "Derslere dön" : "Görevlere dön"}</button>
        </>}
      </div>
    );
  }

  const total = qs.length;
  // Anlık skor: doğru / yanlış ve şu ana kadar kazanılan süre (sunucudaki hesapla aynı kural)
  const good = answers.filter((a) => a.correct).length;
  const maxMin = Number(t.max_minutes ?? 0);
  const qn = Math.max(1, Number(t.questions ?? total));
  const earnedNow = t.reward_mode === "bar"
    ? (Math.round((good * 100) / qn) >= Number(t.pass_pct ?? 80) ? maxMin : 0)
    : Math.floor((maxMin * good) / qn);
  const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
  const sol = S(q.q.data.sol);
  return (
    <>
      <div className="lx-qtop">
        <button className="lx-round" style={{ background: "transparent", color: "var(--muted)", fontSize: 22 }} aria-label="Çık" onClick={() => setExitAsk(true)}>✕</button>
        <div className="lx-progress"><div style={{ width: `${Math.round((answers.length / total) * 100)}%`, background: sc }} /></div>
        <span style={{ flex: "none", fontSize: "0.875em", fontWeight: 800, color: "var(--muted)" }}>{Math.min(answers.length + 1, total)} / {total}</span>
      </div>
      <div ref={scroller} className="lx-scroll nonav">
        <div className="lx-q" key={q.raw.i}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span className="lx-over" style={{ color: sc, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.title || t.name}</span>
            <span style={{ display: "flex", gap: 6, flex: "none" }}>
              {!school && <span className="lx-chip" style={{ height: 28, padding: "0 10px", fontSize: "0.8em", color: "var(--good)" }}>✓ {good}</span>}
              {!school && <span className="lx-chip" style={{ height: 28, padding: "0 10px", fontSize: "0.8em", color: "var(--bad)" }}>✗ {answers.length - good}</span>}
              {!school && !t.retest && maxMin > 0 && <span className="lx-chip" style={{ height: 28, padding: "0 10px", fontSize: "0.8em", color: "#FFC857" }}>+{earnedNow} dk</span>}
              {limitMs > 0 && <span className="lx-chip" style={{ height: 28, padding: "0 10px", fontSize: "0.8em", color: left < 60000 ? "var(--bad)" : "var(--text)" }}>{mm}:{String(ss).padStart(2, "0")}</span>}
            </span>
          </div>
          {q.title && <h1 className="lx-qtitle">{t.subject === "math" ? <MathPara text={q.title} /> : q.title}</h1>}
          <Question q={q.q} math={t.subject === "math"} done={res} api={qapi} />
          {res && sol && (
            <div className="lx-explain">
              <button onClick={() => setOpen(!open)} aria-expanded={open}><span>💡 Neden böyle?</span><span className="lx-muted">{open ? "▲" : "▼"}</span></button>
              {open && <div className="lx-explain-body">{t.subject === "math" ? <MathSolution sol={sol} /> : sol}</div>}
            </div>
          )}
        </div>
      </div>
      {!SWIPE.has(q.q.type) && !(SELF.has(q.q.type) && !res) && (
        <div className={"lx-bottom" + (res ? (res.f >= 0.999 ? " ok" : " no") : "")}>
          {res && (
            <div className="lx-verdict" style={{ color: res.f >= 0.999 ? "var(--good-text)" : "var(--bad-text)" }}>
              <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                <span>{res.f >= 0.999 ? (res.near ? "Doğru sayıldı" : "Doğru! Harika.") : res.f > 0 ? "Kısmen doğru" : "Yanlış"}</span>
                {res.near && <span style={{ fontSize: "0.8em", fontWeight: 700, color: "var(--text)" }}>{res.near}</span>}
                {res.f < 0.999 && res.right && <span style={{ fontSize: "0.8em", fontWeight: 700, color: "var(--text)" }}>Doğrusu: {res.right}</span>}
              </span>
            </div>
          )}
          <div className="lx-btns">
            {res ? <button className={"lx-btn " + (res.f >= 0.999 ? "good" : "bad")} onClick={() => go()}>{idx + 1 >= total ? "Bitir" : "İleri →"}</button>
              : <button className="lx-btn" disabled={!ready} onClick={doCheck}>{school ? (idx + 1 >= total ? "Bitir" : "Cevapla →") : "Kontrol et"}</button>}
          </div>
        </div>
      )}
      {exitAsk && (
        <div style={{ position: "absolute", inset: 0, zIndex: 50, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "flex-end" }} onClick={() => { setExitAsk(false); setExitMsg(""); }}>
          <div className="lx-card" style={{ width: "100%", borderRadius: "28px 28px 0 0", padding: "24px 20px calc(24px + env(safe-area-inset-bottom))", display: "flex", flexDirection: "column", gap: 14 }} onClick={(e) => e.stopPropagation()}>
            <h2 className="lx-h2">Testten çıkılsın mı?</h2>
            <span className="lx-muted">{exitMsg || `Cevapların kaydedildi, sonra kaldığın yerden devam edersin. Çıkış hakkı: ${Math.max(0, (t.max_exits ?? 3) - (t.exits ?? 0))} kaldı.`}</span>
            <div className="lx-btns">
              <button className="lx-btn ghost" onClick={() => { setExitAsk(false); setExitMsg(""); }}>Devam et</button>
              {!exitMsg && <button className="lx-btn bad" onClick={exit}>Çık</button>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const SELF = new Set(["rf", "frei", "open", "writing"]);

/** Sunucudaki test sorusunu ekran sorusuna çevirir */
function toQ(r: Raw, cards: Map<string, Card>, sents: Map<string, Sent>, allCards: Card[], am: string, begriff: D[]): TQ | null {
  const m = r.method;
  if (r.item && r.data) {
    const d = r.data;
    // çoktan seçmeli kipte hesap soruları seçenekli
    if ((m === "num" || m === "term" || m === "rechnen") && am !== "write" && Array.isArray(d.wrong) && (d.wrong as unknown[]).length) {
      const q: QItem = { id: r.item, type: "mc", data: { ...d, options: [S(d.answer), ...(d.wrong as unknown[]).map(S)], answer: 0 } };
      return { raw: r, q, title: S(d.q), kind: "" };
    }
    if (m === "begriff") {
      const others = shuffle(begriff.filter((b) => S(b.term) && S(b.term) !== S(d.term))).slice(0, 3).map((b) => S(b.term));
      if (am !== "write" && others.length >= 3) return { raw: r, q: { id: r.item, type: "wahl", data: { q: S(d.def), options: [S(d.term), ...others], answer: 0, sol: d.ex } }, title: S(d.def), kind: "Kavram" };
      return { raw: r, q: { id: r.item, type: "vwrite", data: { prompt: S(d.def), answer: S(d.term), label: "Kavramı yaz" } }, title: "", kind: "Kavram" };
    }
    const q: QItem = { id: r.item, type: m, data: d };
    return { raw: r, q, title: questionTitle(q), kind: TYPE_LABEL[m] ?? "" };
  }
  const deFr = (r.dir ?? "de_fr") === "de_fr";
  if (r.card) {
    const c = cards.get(r.card); if (!c) return null;
    const ask = deFr ? c.de : c.fr; const ans = deFr ? c.fr : c.de;
    if (m === "quiz") {
      const pool = shuffle(allCards.filter((x) => x.id !== c.id && (deFr ? x.fr : x.de) !== ans)).slice(0, 3).map((x) => (deFr ? x.fr : x.de));
      return { raw: r, q: { id: c.id, type: "mc", data: { q: ask, options: [ans, ...pool], answer: 0 } }, title: ask, kind: deFr ? "Fransızcası?" : "Almancası?" };
    }
    return { raw: r, q: { id: c.id, type: "vwrite", data: { prompt: ask, answer: ans, label: deFr ? "Fransızcasını yaz" : "Almancasını yaz", example: c.example } }, title: "", kind: "Yaz" };
  }
  if (r.sentence) {
    const sn = sents.get(r.sentence); if (!sn) return null;
    if (m === "build") return { raw: r, q: { id: sn.id, type: "order", data: { de: sn.de, chunks: tokens(sn.fr), answer: sn.fr } }, title: "Cümleyi Fransızca kur.", kind: "Cümle" };
    const ask = deFr ? sn.de : sn.fr; const ans = deFr ? sn.fr : sn.de;
    return { raw: r, q: { id: sn.id, type: "vwrite", data: { prompt: ask, answer: ans, label: deFr ? "Fransızcaya çevir" : "Almancaya çevir", long: true } }, title: "", kind: "Cümle" };
  }
  return null;
}

