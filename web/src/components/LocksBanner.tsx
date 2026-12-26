import { useEffect, useState } from "react";
import { useFamily } from "../lib/family";
import { supabase } from "../lib/supabase";

type L = { id: string; child_id: string; status: string; topics: string[]; done: string[]; created_at: string; cleared_at: string | null };

/** Dersin üstünde: testleri kilitlenen çocuklar ve eksik konuları (Eksiklerim) */
export function LocksBanner({ subject }: { subject: string }) {
  const fam = useFamily();
  const [rows, setRows] = useState<L[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    (async () => {
      const since = new Date(Date.now() - 7 * 864e5).toISOString();
      const { data } = await supabase.from("study_locks").select("id,child_id,status,topics,done,created_at,cleared_at")
        .eq("subject", subject).or(`status.neq.cleared,cleared_at.gte.${since}`).order("created_at", { ascending: false }).limit(20);
      const r = (data ?? []) as L[];
      setRows(r);
      const ids = [...new Set(r.flatMap((x) => x.topics))];
      if (ids.length) {
        const { data: d } = await supabase.from("vocab_decks").select("id,name").in("id", ids);
        setNames(Object.fromEntries(((d ?? []) as { id: string; name: string }[]).map((x) => [x.id, x.name.split(" · ").pop() ?? x.name])));
      }
    })();
  }, [subject]);
  if (!rows.length) return null;
  const child = (id: string) => fam.children.find((c) => c.id === id)?.name ?? "";
  return (
    <div className="card" style={{ borderColor: "#FF9A5A" }}>
      <strong>🎯 Eksik konular</strong>
      {rows.map((l) => (
        <div key={l.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span className="small"><b>{child(l.child_id)}</b> · {l.status === "cleared" ? "✓ kilit açıldı" : l.status === "retest" ? "konular tamam, tekrar testi bekleniyor" : "testler kilitli, konu çalışıyor"} · {new Date(l.created_at).toLocaleDateString("tr-TR")}</span>
          <span className="muted small">{l.topics.map((t) => (l.done.includes(t) ? "✓ " : "○ ") + (names[t] ?? "…")).join(" · ")}</span>
        </div>
      ))}
    </div>
  );
}
