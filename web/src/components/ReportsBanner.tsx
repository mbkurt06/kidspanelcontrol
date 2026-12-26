import { useCallback, useEffect, useState } from "react";
import { useFamily } from "../lib/family";
import { errorText, supabase } from "../lib/supabase";

type Rep = {
  id: string; child_id: string | null; item_kind: string; item_id: string; deck_id: string | null; subject: string;
  reason: string; note: string | null; label: string | null; status: string; created_at: string;
};

const REASON: Record<string, string> = {
  wrong_answer: "Cevap yanlış", options: "Şık eksik/yanlış", image: "Resim yok/bozuk", text: "Soru hatalı", other: "Diğer",
};

/** Dersin ana sayfası üstünde: çocukların bildirdiği hatalı sorular */
export function ReportsBanner({ subject }: { subject: string }) {
  const fam = useFamily();
  const [reps, setReps] = useState<Rep[]>([]);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("item_reports").select("*").eq("subject", subject).eq("status", "open").order("created_at", { ascending: false }).range(0, 499);
    if (error) return setErr(errorText(error));
    setReps((data ?? []) as Rep[]);
  }, [subject]);
  useEffect(() => { load(); }, [load]);

  async function resolve(r: Rep) {
    const { error } = await supabase.from("item_reports").update({ status: "resolved", resolved_at: new Date().toISOString() }).eq("id", r.id);
    if (error) return setErr(errorText(error));
    setReps((x) => x.filter((y) => y.id !== r.id));
  }

  if (!reps.length) return err ? <p className="error">{err}</p> : null;
  const name = (id: string | null) => fam.children.find((c) => c.id === id)?.name ?? "—";
  const byChild = new Map<string, number>();
  for (const r of reps) byChild.set(name(r.child_id), (byChild.get(name(r.child_id)) ?? 0) + 1);
  const fmt = (iso: string) => new Date(iso).toLocaleString("tr-TR", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <section className="card stack" style={{ gap: 8, borderColor: "var(--warn, #F2B134)" }}>
      <button className="row" onClick={() => setOpen(!open)} style={{ background: "none", border: 0, padding: 0, color: "inherit", textAlign: "left", alignItems: "center", gap: 10, cursor: "pointer" }}>
        <span style={{ fontSize: 20 }}>⚑</span>
        <span className="stack" style={{ gap: 0, flex: 1 }}>
          <b>{reps.length} hatalı soru bildirildi</b>
          <span className="tiny muted">{[...byChild.entries()].map(([n, c]) => `${n} ${c}`).join(" · ")} · {open ? "gizle" : "listeyi aç"}</span>
        </span>
        <span>{open ? "▲" : "▼"}</span>
      </button>
      {err && <p className="error">{err}</p>}
      {open && reps.map((r) => (
        <div key={r.id} className="stack" style={{ gap: 2, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
          <span className="small"><b>{r.label || "(soru)"}</b></span>
          <span className="tiny muted">{name(r.child_id)} · {REASON[r.reason] ?? r.reason} · {fmt(r.created_at)}</span>
          {r.note && <span className="small">“{r.note}”</span>}
          <button className="btn ghost small" style={{ alignSelf: "flex-start" }} onClick={() => resolve(r)}>✓ Çözüldü olarak işaretle</button>
        </div>
      ))}
    </section>
  );
}
