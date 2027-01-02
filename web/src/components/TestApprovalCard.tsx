import { useState } from "react";
import { supabase } from "../lib/supabase";
import { useFamily } from "../lib/family";

const Hourglass = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 3h12M6 21h12" strokeWidth="2.4" />
    <path d="M7.5 3.5v2.2c0 1.6 1 3 2.6 4.4L12 12l1.9-1.9c1.6-1.4 2.6-2.8 2.6-4.4V3.5M7.5 20.5v-2.2c0-1.6 1-3 2.6-4.4L12 12l1.9 1.9c1.6 1.4 2.6 2.8 2.6 4.4v2.2" />
    <path d="M9.6 7.2h4.8L12 9.6z" fill="currentColor" stroke="none" />
    <path d="M12 10.5v5" strokeWidth="1.1" />
    <path d="M8.4 19.6c.6-1.9 2-2.8 3.6-2.8s3 .9 3.6 2.8z" fill="currentColor" stroke="none" />
  </svg>
);
const Bolt = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
    <path d="M13.2 2.5 5.6 13.1h5.2l-1.6 8.4 7.9-10.9h-5.3z" />
  </svg>
);

/** Ders testlerinden kazanılan süre: çipe basınca "onayımla" (kum saati) ↔ "otomatik" (şimşek) */
export default function TestApprovalCard({ onChanged }: { onChanged?: () => void }) {
  const fam = useFamily();
  const kids = fam.children.filter((c) => !c.is_test);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  if (!kids.length) return null;
  const on = (id: string) => !!(fam.children.find((c) => c.id === id) as { test_approval?: boolean } | undefined)?.test_approval;

  async function flip(id: string) {
    setBusy(id); setErr("");
    const { error } = await supabase.rpc("parent_set_test_approval", { p_children: [id], p_on: !on(id) });
    if (error) setErr(error.message);
    await fam.reload();
    setBusy(null);
    onChanged?.();
  }

  return (
    <section className="tap-card">
      {kids.map((k) => {
        const man = on(k.id);
        return (
          <button key={k.id} type="button" className={"tap-chip " + (man ? "man" : "auto")} disabled={busy === k.id}
            aria-pressed={man} aria-label={`${k.name}: ${man ? "test süresi onayımla" : "test süresi otomatik"}`}
            title={man ? "Test süresi onayına düşer" : "Test süresi otomatik verilir"} onClick={() => flip(k.id)}>
            <span>{k.name}</span>
            <span className="tap-ic">{man ? <Hourglass /> : <Bolt />}</span>
          </button>
        );
      })}
      {err && <span className="small danger-text" style={{ flexBasis: "100%" }}>{err}</span>}
    </section>
  );
}
