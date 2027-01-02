import { useState } from "react";
import { supabase } from "../lib/supabase";
import { useFamily } from "../lib/family";

/** Ders testlerinden kazanılan süre: çocuk bazında "Onayımla" ya da "Otomatik" */
export default function TestApprovalCard({ onChanged }: { onChanged?: () => void }) {
  const fam = useFamily();
  const kids = fam.children.filter((c) => !c.is_test);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  if (!kids.length) return null;
  const on = (id: string) => !!(fam.children.find((c) => c.id === id) as { test_approval?: boolean } | undefined)?.test_approval;
  const allOn = kids.every((k) => on(k.id)), allOff = kids.every((k) => !on(k.id));

  async function set(ids: string[], v: boolean) {
    setBusy(true); setMsg("");
    const { data, error } = await supabase.rpc("parent_set_test_approval", { p_children: ids, p_on: v });
    setBusy(false);
    if (error) { setMsg(error.message); return; }
    if (!v && Number(data) > 0) setMsg(`Onay bekleyen ${data} test onaylandı, süreler telefona geçti.`);
    await fam.reload();
    onChanged?.();
  }

  const Seg = ({ v, ids }: { v: boolean | null; ids: string[] }) => (
    <div className="seg" role="group">
      <button type="button" className={v === true ? "on" : ""} disabled={busy} onClick={() => set(ids, true)}>Onayımla</button>
      <button type="button" className={v === false ? "on" : ""} disabled={busy} onClick={() => set(ids, false)}>Otomatik</button>
    </div>
  );

  return (
    <section className="card stack" style={{ gap: 10 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <b>🧪 Test süreleri</b>
        <span className="muted tiny">ders testlerinden kazanılan süre</span>
      </div>
      {kids.length > 1 && (
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span className="small"><b>Tüm çocuklar</b></span>
          <Seg v={allOn ? true : allOff ? false : null} ids={kids.map((k) => k.id)} />
        </div>
      )}
      {kids.map((k) => (
        <div key={k.id} className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span className="small" style={{ color: k.color }}>{k.name}</span>
          <Seg v={on(k.id)} ids={[k.id]} />
        </div>
      ))}
      <span className="muted tiny">Onayımla: test bitince süre onayına düşer. Otomatik: süre hemen verilir; onay bekleyenler de o an onaylanır.</span>
      {msg && <span className="small good-text">{msg}</span>}
    </section>
  );
}
