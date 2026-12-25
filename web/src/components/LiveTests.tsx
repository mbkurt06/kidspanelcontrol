import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFamily } from "../lib/family";
import { supabase } from "../lib/supabase";
import { useBackClose } from "../lib/useBackClose";
import { MathText } from "./MathText";
import { QDetail, QLine, secText, useQuestionHistory } from "./QuestionInfo";
import { ALL_SUBJECTS } from "../lib/subjects";

const LNAME: Record<string, string> = Object.fromEntries(ALL_SUBJECTS.map((x) => [x.code, x.label]));

type Ans = { i?: number; correct?: boolean; score?: number; given?: string | null; card?: string; method?: string; sec?: number };
type Item = { i: number; sec?: number; method: string; points?: number; card?: string; item?: string; sentence?: string; pick?: string | null; dir?: string; data?: Record<string, unknown> };
type Run = {
  id: string; child_id: string; test_id: string; task_run_id: string | null; questions: number; started_at: string; progress_at: string | null;
  answers: Ans[] | null; items: Item[] | null; attempt: number; paused_at: string | null; exits?: { at: string; back?: string }[] | null;
};
type Dev = { child_id: string; foreground_package: string | null; live: boolean | null; updated_at: string };
type Test = {
  id: string; name: string; subject: string | null; kind: string; reward_mode: string; reward_minutes: number; pass_pct: number; pass_grade: number | null;
  time_limit_min: number | null; mix?: { max_exits?: number } | null; grade_scale: { min: number; grade: number }[] | null; reward_by_grade: Record<string, number> | null;
};
type Sess = { child_id: string; subject: string; seconds: number; cards: number; known: number };
type Live = { run: Run; test?: Test; max: number };

/** Bu süreden uzun cevap gelmezse "yarıda kaldı" sayılır */
const IDLE_MS = 10 * 60000;
const DEF_SCALE = [{ min: 87.5, grade: 1 }, { min: 75, grade: 2 }, { min: 62.5, grade: 3 }, { min: 50, grade: 4 }, { min: 25, grade: 5 }, { min: 0, grade: 6 }];
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const frac = (a: Ans) => Math.max(0, Math.min(1, a.score ?? (a.correct ? 1 : 0)));
const n1 = (x: number) => (Math.round(x * 10) / 10).toString().replace(".", ",");
function gradeFor(pct: number, scale: Test["grade_scale"]) {
  const s = [...(scale?.length ? scale : DEF_SCALE)].sort((a, b) => b.min - a.min);
  return s.find((e) => pct >= e.min)?.grade ?? 6;
}
function ago(iso: string | null, now: number) {
  if (!iso) return null;
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  return s < 60 ? `${s} sn önce` : s < 3600 ? `${Math.floor(s / 60)} dk önce` : `${Math.floor(s / 3600)} sa önce`;
}

/** Test sürerken anlık durum: doğru/yanlış, puan, şimdilik kazanılan süre */
function stats(l: Live) {
  const ans = (l.run.answers ?? []).filter((a) => a.i != null);
  const items = l.run.items ?? [];
  const t = l.test;
  const done = ans.length, good = ans.filter((a) => frac(a) >= 0.999).length, wrong = done - good;
  const q = Math.max(1, l.run.questions || items.length);
  const school = !!t && t.kind !== "practice";
  let score = 0, maxDone = 0, maxAll = 0;
  for (const it of items) maxAll += Number(it.points) || 0;
  for (const a of ans) { const it = items.find((x) => x.i === a.i); const p = Number(it?.points) || 0; score += frac(a) * p; maxDone += p; }
  const pct = school ? (maxDone ? (score * 100) / maxDone : 0) : done ? (good * 100) / done : 0;
  const grade = school ? gradeFor(pct, t?.grade_scale ?? null) : null;
  let earned = 0;
  if (t) {
    if (!school) earned = t.reward_mode === "bar" ? (pct >= t.pass_pct ? l.max : 0) : Math.floor((l.max * good) / q);
    else if (t.reward_mode === "grade") earned = Number(t.reward_by_grade?.[String(grade)] ?? 0);
    else if (t.reward_mode === "bar") earned = (grade ?? 6) <= (t.pass_grade ?? 3) ? l.max : 0;
    else earned = Math.floor((l.max * score) / Math.max(1, maxAll));
  }
  const left = school && t?.time_limit_min ? Math.max(0, new Date(l.run.started_at).getTime() + t.time_limit_min * 60000 - Date.now()) : null;
  return { done, good, wrong, q, pct, school, score, maxDone, maxAll, grade, earned, left };
}


/** Şu an süren / duraklatılmış / teslim bekleyen testler: tek satır, dokununca soru soru. Test yoksa hiç görünmez. */
export function LiveTests({ onChange }: { onChange?: () => void }) {
  const fam = useFamily();
  const [live, setLive] = useState<Live[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const tests = useRef<Record<string, Test>>({});
  const maxes = useRef<Record<string, number>>({});
  const labels = useRef<Record<string, string>>({});
  const [devs, setDevs] = useState<Dev[]>([]);
  const prevCount = useRef(0);
  const pauseOf = (run: Run): string | null => {
    const d = devs.find((x) => x.child_id === run.child_id);
    const fresh = d && now - new Date(d.updated_at).getTime() < 5 * 60000;
    if (fresh && d.live === false) return "ekran kapalı";
    if (fresh && d.foreground_package && d.foreground_package !== "app.orbit") return `şu an ${labels.current[d.foreground_package] ?? d.foreground_package} açık`;
    if (run.paused_at && (!run.progress_at || run.paused_at > run.progress_at)) return "testten çıktı";
    if (now - new Date(run.progress_at ?? run.started_at).getTime() > IDLE_MS) return "uzun süredir cevap yok";
    return null;
  };

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 12 * 3600e3).toISOString();
    const r = await supabase.from("test_runs").select("id,child_id,test_id,task_run_id,questions,started_at,progress_at,answers,items,attempt,paused_at,exits").eq("status", "started").gte("started_at", since).order("started_at");
    const runs = (r.data ?? []) as Run[];
    const needT = [...new Set(runs.map((x) => x.test_id))].filter((id) => !tests.current[id]);
    if (needT.length) {
      const { data } = await supabase.from("study_tests").select("id,name,subject,kind,reward_mode,reward_minutes,pass_pct,pass_grade,time_limit_min,grade_scale,reward_by_grade,mix").in("id", needT);
      for (const t of (data ?? []) as Test[]) tests.current[t.id] = t;
    }
    const needM = runs.filter((x) => x.task_run_id && maxes.current[x.id] == null);
    if (needM.length) {
      const r1 = await supabase.from("task_runs").select("id,task_id").in("id", needM.map((x) => x.task_run_id!));
      const trs = (r1.data ?? []) as { id: string; task_id: string }[];
      const ids = [...new Set(trs.map((x) => x.task_id))];
      const r2 = ids.length ? await supabase.from("tasks").select("id,reward_minutes").in("id", ids) : null;
      const tk = (r2?.data ?? []) as { id: string; reward_minutes: number | null }[];
      for (const x of needM) {
        const tid = trs.find((y) => y.id === x.task_run_id)?.task_id;
        const m = tk.find((y) => y.id === tid)?.reward_minutes;
        maxes.current[x.id] = Number(m ?? tests.current[x.test_id]?.reward_minutes ?? 0);
      }
    }
    const kidsLive = [...new Set(runs.map((x) => x.child_id))];
    if (kidsLive.length) {
      const { data: ds } = await supabase.from("device_status").select("child_id,foreground_package,live,updated_at").in("child_id", kidsLive);
      const dl = (ds ?? []) as Dev[];
      const pk = [...new Set(dl.map((x) => x.foreground_package).filter((x): x is string => !!x && x !== "app.orbit"))].filter((x) => !labels.current[x]);
      if (pk.length) {
        const { data: ca } = await supabase.from("child_apps").select("package,label").in("package", pk);
        for (const a of (ca ?? []) as { package: string; label: string | null }[]) if (a.label) labels.current[a.package] = a.label;
      }
      setDevs(dl);
    }
    // bir test bitince (liste kısalınca) sayfanın geri kalanı da yenilensin
    if (runs.length < prevCount.current) onChange?.();
    prevCount.current = runs.length;
    setLive(runs.map((run) => ({ run, test: tests.current[run.test_id], max: maxes.current[run.id] ?? tests.current[run.test_id]?.reward_minutes ?? 0 })));
  }, [onChange]);

  useEffect(() => {
    load();
    const a = setInterval(() => { if (document.visibilityState === "visible") load(); }, 5000);
    const b = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(a); clearInterval(b); };
  }, [load]);

  const kids = new Set(fam.statChildren.map((c) => c.id));
  const shown = live.filter((l) => kids.has(l.run.child_id));
  const name = (id: string) => fam.children.find((c) => c.id === id)?.name ?? "";
  const cur = live.find((l) => l.run.id === open);
  if (!shown.length && !cur) return null;
  return (
    <>
      <div className="card lesson-list">
        {shown.map((l) => ({ l, st: stats(l), why: pauseOf(l.run) }))
          .sort((a, b) => Number(!!a.why) - Number(!!b.why))
          .map(({ l, st, why }) => {
            const full = st.done >= st.q;
            return (
              <button key={l.run.id} className={`lesson-line live-line${why || full ? " idle" : ""}`} onClick={() => setOpen(l.run.id)}>
                {full ? <span className="lesson-ico">✓</span> : why ? <span className="lesson-ico">⏸</span> : <span className="lesson-ico"><span className="live-dot" /></span>}
                <span className="grow">
                  <b>{name(l.run.child_id)}</b> · {LNAME[l.test?.subject ?? "fr"] ?? ""}
                  <br /><span className="tiny muted">{full ? "bitti · teslim bekleniyor" : why ? `duraklatıldı · ${why}` : l.run.progress_at ? `son cevap ${ago(l.run.progress_at, now)}` : "başladı"}</span>
                </span>
                <span className="small" style={{ textAlign: "right" }}>
                  {st.done}/{st.q} · <span className="good-text">{st.good}</span>/<span className="danger-text">{st.wrong}</span>
                  {l.test ? <><br /><span className="tiny muted">şimdilik {st.earned} dk{(l.run.exits?.length ?? 0) > 0 ? ` · çıkış ${l.run.exits!.length}/${l.test.mix?.max_exits ?? 3}` : ""}</span></> : null}
                </span>
              </button>
            );
          })}
      </div>
      {cur && <LiveSheet l={cur} child={name(cur.run.child_id)} onClose={() => setOpen(null)} now={now} />}
    </>
  );
}

/** Canlı testin soru soru görünümü (kendiliğinden yenilenir) */
function LiveSheet({ l, child, onClose, now }: { l: Live; child: string; onClose: () => void; now: number }) {
  useBackClose(onClose);
  const st = stats(l);
  const [cards, setCards] = useState<Record<string, { fr: string; de: string }>>({});
  const items = l.run.items ?? [];
  // cümle soruları (cümle kur / çeviri): metinleri ayrıca yükle
  const [sents, setSents] = useState<Record<string, { fr: string; de: string }>>({});
  useEffect(() => {
    const ids = [...new Set(items.map((x) => x.sentence).filter(Boolean))] as string[];
    const need = ids.filter((id) => !sents[id]);
    if (!need.length) return;
    supabase.from("vocab_sentences").select("id,fr,de").in("id", need).then(({ data }) => {
      setSents((c) => ({ ...c, ...Object.fromEntries(((data ?? []) as { id: string; fr: string; de: string }[]).map((x) => [x.id, { fr: x.fr, de: x.de }])) }));
    });
  }, [l.run.id, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const ids = [...new Set(items.map((x) => x.card).filter(Boolean))] as string[];
    const need = ids.filter((id) => !cards[id]);
    if (!need.length) return;
    supabase.from("vocab_cards").select("id,fr,de").in("id", need).then(({ data }) => {
      setCards((c) => ({ ...c, ...Object.fromEntries(((data ?? []) as { id: string; fr: string; de: string }[]).map((x) => [x.id, { fr: x.fr, de: x.de }])) }));
    });
  }, [l.run.id, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const ans = (l.run.answers ?? []).filter((a) => a.i != null).slice().reverse();
  const hist = useQuestionHistory(l.run.child_id, l.run.started_at, items, l.run.id);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  function qText(it?: Item): string {
    if (!it) return "";
    const d = (it.data ?? {}) as Record<string, unknown>;
    if (it.card) { const c = cards[it.card]; return c ? (it.dir === "de_fr" ? c.de : c.fr) : "…"; }
    if (it.sentence) { const c = sents[it.sentence]; return c ? (it.dir === "fr_de" ? c.fr : c.de) : "…"; }
    return String(d.expr || d.def || d.q || d.s || d.text || "").replace(/\[\[[^\]]*\]\]/g, "____").slice(0, 160);
  }
  function right(it?: Item): string {
    if (!it) return "";
    const d = (it.data ?? {}) as Record<string, unknown>;
    if (it.card) { const c = cards[it.card]; return c ? (it.dir === "de_fr" ? c.fr : c.de) : ""; }
    if (it.sentence) { const c = sents[it.sentence]; return c ? (it.dir === "fr_de" ? c.de : c.fr) : ""; }
    if (Array.isArray(d.options) && typeof d.answer === "number") return String((d.options as string[])[d.answer] ?? "");
    if (it.method === "begriff") return String(d.term ?? "");
    if (typeof d.text === "string" && d.text.includes("[[")) return [...d.text.matchAll(/\[\[([^\]]*)\]\]/g)].map((m) => m[1]).join(" | ");
    return d.answer != null && typeof d.answer !== "object" ? String(d.answer) : "";
  }
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet stack" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "92vh", overflowY: "auto" }}>
        <h2><span className="live-dot" /> {child} · {l.test?.name ?? "Test"}</h2>
        <span className="small">
          {st.done} / {st.q} soru · <span className="good-text">{st.good} doğru</span> · <span className="danger-text">{st.wrong} yanlış</span>
          {st.school ? ` · ${n1(st.score)}/${n1(st.maxDone)} puan · şu an not ${st.grade}` : ` · %${Math.round(st.pct)}`}
          {l.test ? ` · şimdilik ${st.earned} dk` : ""}
        </span>
        <span className="tiny muted">{l.run.progress_at ? `Son cevap ${ago(l.run.progress_at, now)}` : "Henüz cevap yok"} · kendiliğinden yenilenir · ayrıntı ve çözüm için soruya bas</span>
        {hist && ans.length > 0 && (() => {
          const done = ans.map((a) => items.find((x) => x.i === a.i)).filter((x): x is Item => !!x);
          const nw = done.filter((it) => !hist.get(it.item ?? it.card ?? it.sentence ?? "")?.n).length;
          const wl = done.filter((it) => it.pick === "wrong").length;
          const sec = ans.reduce((t, a) => t + (a.sec ?? 0), 0);
          return <span className="small">🆕 {nw} yeni · 🔁 {done.length - nw} tekrar{wl ? ` (${wl}'i yanlış listesinden)` : ""}{sec ? ` · ⏱ ${secText(sec)}` : ""}</span>;
        })()}
        {!ans.length && <p className="muted small">Henüz cevaplanan soru yok.</p>}
        {ans.map((a) => {
          const it = items.find((x) => x.i === a.i);
          const f = frac(a);
          return (
            <div key={a.i} className="live-row" role="button" tabIndex={0} style={{ cursor: "pointer" }}
              onClick={() => setOpen((x) => ({ ...x, [a.i!]: !x[a.i!] }))}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen((x) => ({ ...x, [a.i!]: !x[a.i!] })); } }}>
              <b className={f >= 0.999 ? "good-text" : f > 0 ? "" : "danger-text"}>{f >= 0.999 ? "✓" : f > 0 ? "≈" : "✗"}</b>
              <span className="grow small">
                <span className="muted">{(a.i ?? 0) + 1}. </span>
                {it?.data?.expr ? <MathText text={String(it.data.expr)} /> : qText(it)}
                {f < 0.999 && right(it) ? <><br /><span className="tiny muted">doğrusu {right(it)}</span></> : null}
                {it && <QLine it={it} hist={hist} open={!!open[a.i!]} />}
                {it && open[a.i!] && <QDetail it={it} a={a} right={f >= 0.999 ? right(it) : undefined} math={l.test?.subject === "math"} />}
              </span>
              <span className={`small ${f >= 0.999 ? "" : "danger-text"}`} style={{ whiteSpace: "pre-wrap", maxWidth: "40%", textAlign: "right" }}>{a.given || "—"}
                {a.sec != null && <><br /><span className="tiny muted">⏱ {secText(a.sec)}</span></>}</span>
            </div>
          );
        })}
        <button className="btn ghost" onClick={onClose}>Kapat</button>
      </div>
    </div>,
    document.body,
  );
}
