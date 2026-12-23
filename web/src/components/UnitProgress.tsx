import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useFamily } from "../lib/family";
import { errorText, supabase } from "../lib/supabase";
import { useBackClose } from "../lib/useBackClose";
import { MathText } from "./MathText";

/** [etiket, kaç kez, doğru, son cevap doğru mu (null = hiç)] */
type It = [string, number, number, boolean | null];
type PDeck = { id: string; name: string; unit: number | null; section: number | null; book: string | null; items: It[] };
type Filter = "all" | "unseen" | "wrong";

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

function stat(items: It[]) {
  let seen = 0, n = 0, ok = 0, lastBad = 0;
  for (const [, c, g, l] of items) { if (c) seen++; n += c; ok += g; if (l === false) lastBad++; }
  return { total: items.length, seen, n, ok, bad: n - ok, lastBad };
}

function Bar({ s }: { s: ReturnType<typeof stat> }) {
  const t = Math.max(s.total, 1);
  const good = s.seen - s.lastBad;
  return (
    <span className="unit-bar">
      <i style={{ width: `${(good * 100) / t}%`, background: "var(--good)" }} />
      <i style={{ width: `${(s.lastBad * 100) / t}%`, background: "var(--bad)" }} />
    </span>
  );
}

/** Analiz › Dersler: ünite / konu / soru bazlı — hangi soruyu kaç kez gördü, kaç doğru/yanlış, hiç görmediği sorular */
export function UnitProgress({ code, title, onClose }: { code: string; title: string; onClose: () => void }) {
  useBackClose(onClose);
  const fam = useFamily();
  const kids = useMemo(() => fam.children.filter((c) => !c.is_test || fam.statChildren.some((s) => s.id === c.id)), [fam.children, fam.statChildren]);
  const [child, setChild] = useState<string>(() => (fam.statChildren.length === 1 ? fam.statChildren[0].id : kids[0]?.id ?? ""));
  const [data, setData] = useState<PDeck[] | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    if (!child) return;
    let live = true;
    setData(null); setErr("");
    supabase.rpc("parent_subject_progress", { p_child: child, p_subject: code }).then(({ data, error }) => {
      if (!live) return;
      if (error) setErr(errorText(error)); else setData((data as PDeck[]) ?? []);
    });
    return () => { live = false; };
  }, [child, code]);

  const units = useMemo(() => {
    const m = new Map<string, PDeck[]>();
    for (const d of data ?? []) {
      const k = d.unit != null ? `Ünite ${ROMAN[d.unit] ?? d.unit}` : d.book ?? "Diğer";
      m.set(k, [...(m.get(k) ?? []), d]);
    }
    return [...m.entries()];
  }, [data]);

  const all = stat((data ?? []).flatMap((d) => d.items));
  const vocab = code === "fr" || code === "en";

  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet stack" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "92vh", overflowY: "auto" }}>
        <h2>{title} · ünite takibi</h2>
        <div className="chips">
          {kids.map((c) => (
            <button key={c.id} className={`chip small ${child === c.id ? "on" : ""}`} onClick={() => setChild(c.id)}>{c.name}</button>
          ))}
        </div>
        <div className="chips">
          {([["all", "Tümü"], ["unseen", "Hiç görmedi"], ["wrong", "Son cevabı yanlış"]] as const).map(([k, l]) => (
            <button key={k} className={`chip small ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
        {err && <p className="error">{err}</p>}
        {!data && !err && <p className="muted small">Yükleniyor…</p>}
        {data && (
          <p className="small muted" style={{ margin: 0 }}>
            Toplam {all.total} {vocab ? "kelime" : "soru"} · {all.seen} görüldü · {all.total - all.seen} hiç görmedi · {all.n} deneme · {all.ok} ✓ · {all.bad} ✗
          </p>
        )}
        {units.map(([u, ds]) => {
          const us = stat(ds.flatMap((d) => d.items));
          return (
            <section key={u} className="card stack" style={{ gap: 6 }}>
              <div className="unit-line">
                <b className="unit-name">{u}</b>
                <span className="unit-num">{us.seen}/{us.total} görüldü</span>
                <Bar s={us} />
              </div>
              <span className="tiny muted">{us.n} deneme · {us.ok} doğru · {us.bad} yanlış{us.lastBad ? ` · ${us.lastBad} sorunun son cevabı yanlış` : ""}</span>
              {ds.map((d) => {
                const s = stat(d.items);
                const isOpen = open === d.id;
                const list = d.items.filter((it) => filter === "all" || (filter === "unseen" ? it[1] === 0 : it[3] === false));
                if (filter !== "all" && !list.length) return null;
                return (
                  <div key={d.id}>
                    <div className="unit-line clickable" role="button" tabIndex={0} onClick={() => setOpen(isOpen ? null : d.id)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(isOpen ? null : d.id); } }}>
                      <span className="unit-name">{isOpen ? "▾ " : "▸ "}{d.name}</span>
                      <span className="unit-num" style={s.seen && s.seen === s.total ? { color: "var(--good)" } : undefined}>
                        {s.seen}/{s.total}{s.n ? ` · ${s.ok}✓ ${s.bad}✗` : ""}{filter !== "all" ? ` · ${list.length}` : ""}
                      </span>
                      <Bar s={s} />
                    </div>
                    {isOpen && (
                      <div className="stack" style={{ gap: 0, margin: "4px 0 8px", fontSize: 12 }}>
                        <div className="row tiny muted" style={{ justifyContent: "space-between", padding: "4px 0" }}>
                          <span>{vocab ? "Kelime" : "Soru"}</span><span>görüldü · ✓ · ✗ · son</span>
                        </div>
                        {list.map(([label, n, ok, last], i) => (
                          <div key={i} className="row" style={{ justifyContent: "space-between", gap: 8, padding: "5px 0", borderTop: "1px solid var(--line)", alignItems: "baseline" }}>
                            <span style={{ minWidth: 0, flex: 1, color: n ? undefined : "var(--muted)" }}><MathText text={label || "—"} /></span>
                            <span style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                              {n ? <>{n}× · {ok} · {n - ok} · <b style={{ color: last ? "var(--good)" : "var(--bad)" }}>{last ? "✓" : "✗"}</b></> : <span className="muted">hiç görmedi</span>}
                            </span>
                          </div>
                        ))}
                        {!list.length && <span className="muted tiny">Bu filtrede soru yok.</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          );
        })}
        {data && !data.length && <p className="muted small">Bu derste henüz ünite yok.</p>}
      </div>
    </div>,
    document.body,
  );
}
