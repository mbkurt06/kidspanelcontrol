import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { MathSolution, MathText } from "./MathText";

/** Test sorusu (çalışma anındaki kopya) ve cevabı: canlı test ve test geçmişinde ortak */
export type QItem = { i: number; method: string; card?: string; item?: string; sentence?: string; pick?: string | null; data?: Record<string, unknown> };
export type QAns = { i?: number; correct?: boolean; score?: number; given?: string | null; sec?: number };
export type QHist = Map<string, { n: number; ok: number; last: string }>;

export const qKey = (it: QItem) => it.item ?? it.card ?? it.sentence ?? "";

/** Her sorunun bu testten önceki geçmişi: kaç kez soruldu, kaç doğru, son ne zaman */
export function useQuestionHistory(childId: string, startedAt: string, items: QItem[], runId: string): QHist | null {
  const [hist, setHist] = useState<QHist | null>(null);
  useEffect(() => {
    const ids = (k: "item" | "card" | "sentence") => [...new Set(items.map((it) => it[k]).filter((x): x is string => !!x))];
    const q = (col: string, list: string[]) => list.length
      ? supabase.from("vocab_answers").select(`${col},correct,at`).eq("child_id", childId).lt("at", startedAt).in(col, list).range(0, 9999)
      : Promise.resolve({ data: [] as unknown[], error: null });
    Promise.all([q("item_id", ids("item")), q("card_id", ids("card")), q("sentence_id", ids("sentence"))]).then((rs) => {
      const m: QHist = new Map();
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
  }, [runId, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  return hist;
}

const dm = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit" });
export const secText = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} dk ${s % 60} sn` : `${s} sn`);

/** Sorunun hizasındaki küçük satır: yeni / kaçıncı kez, önceki doğru-yanlış, nereden seçildi */
export function QLine({ it, hist, open }: { it: QItem; hist: QHist | null; open?: boolean }) {
  const ref = (it.data?.ref ?? null) as { page?: unknown } | null;
  const pg = ref?.page != null && ref.page !== "" ? `📖 S. ${ref.page} · ` : "";
  if (!hist) return pg ? <><br /><span className="tiny muted">{pg.slice(0, -3)}</span></> : null;
  const h = hist.get(qKey(it));
  const from = it.pick === "wrong" ? " · yanlış listesinden" : it.pick === "once" ? " · 1 kez bilmişti" : it.pick === "solid" ? " · sağlam bildiği" : "";
  const hs = h?.n ? `🔁 ${h.n + 1}. kez · önceki ${h.ok}✓ ${h.n - h.ok}✗${open ? ` · son ${dm(h.last)}` : ""}` : "🆕 yeni";
  return <><br /><span className="tiny muted">{pg}{hs}{from}</span></>;
}

/** Açılan soru: soru metni, seçenekler (doğru / seçtiği), doğru cevap, çözüm */
export function QDetail({ it, a, right, math }: { it: QItem; a?: QAns; right?: string; math?: boolean }) {
  const d = it.data ?? {};
  const g = a?.given != null ? String(a.given).trim() : "";
  let opts: { t: string; ok: boolean; chosen: boolean }[] = [];
  if (Array.isArray(d.options) && (it.method === "mc" || it.method === "multi")) {
    const rs = it.method === "multi" ? new Set(Array.isArray(d.answer) ? (d.answer as unknown[]).map(Number) : [])
      : new Set([Number(d.answer), ...(Array.isArray(d.also) ? (d.also as unknown[]).map(Number) : [])]);
    opts = (d.options as unknown[]).map((o, k) => {
      const t = String(o).trim();
      const chosen = it.method === "multi" ? g.split(/\s*[;|]\s*|,\s+/).includes(t) || (g.includes(t) && t.length > 1) : g === t;
      return { t, ok: rs.has(k), chosen };
    });
  } else if (Array.isArray(d.wrong) && (d.wrong as unknown[]).length && d.answer != null) {
    opts = [String(d.answer), ...(d.wrong as unknown[]).slice(0, 3).map(String)].map((t, k) => ({ t, ok: k === 0, chosen: g === t.trim() }));
  }
  return (
    <>
      {d.q && d.expr ? <><br /><span className="tiny muted">{String(d.q)}</span></> : null}
      {opts.length > 0 && (
        <span className="stack" style={{ gap: 1, margin: "4px 0 0" }}>
          <span className="tiny muted">Seçenekler</span>
          {opts.map((o, k) => <span key={k} className={`tiny ${o.ok ? "good-text" : o.chosen ? "danger-text" : "muted"}`}>{o.ok ? "✓" : o.chosen ? "✗" : "·"} <MathText text={o.t} />{o.chosen ? " ← seçti" : ""}</span>)}
        </span>
      )}
      {right ? <><br /><span className="tiny muted">doğru cevap {right}</span></> : null}
      {typeof d.sol === "string" && d.sol.trim() ? (
        <span style={{ display: "block", background: "var(--surface-2, rgba(127,127,127,.08))", borderRadius: 8, padding: "6px 8px", marginTop: 4 }}>
          <span className="tiny muted">Çözüm</span>
          {math || it.method === "rechnen" ? <MathSolution sol={String(d.sol)} /> : <span className="small" style={{ display: "block", whiteSpace: "pre-wrap" }}>{String(d.sol)}</span>}
        </span>
      ) : null}
    </>
  );
}
