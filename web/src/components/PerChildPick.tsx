import { useState } from "react";
import { useFamily } from "../lib/family";

export type PickOption = { id: string; label: string };

/**
 * Tüm çocuklar için bir seçim + "Çocuğa göre farklı": her çocuk için ayrı seçim (boş = genel).
 * [byChild]: çocuk id → seçim id (sadece genelden farklı olanlar).
 */
export function PerChildPick({
  label, options, value, byChild, onChange, emptyLabel = "—", allowEmpty = true,
}: {
  label: string;
  options: PickOption[];
  value: string | null;
  byChild: Record<string, string>;
  onChange: (value: string | null, byChild: Record<string, string>) => void;
  emptyLabel?: string;
  allowEmpty?: boolean;
}) {
  const fam = useFamily();
  const has = Object.keys(byChild).some((k) => fam.children.some((c) => c.id === k));
  const [open, setOpen] = useState(has);
  const clean = (m: Record<string, string>, v: string | null) => Object.fromEntries(Object.entries(m).filter(([, x]) => x && x !== v));
  return (
    <div className="per-child-pick">
      <label className="row gap-xs wrap" style={{ alignItems: "center" }}>
        <span className="muted small">{label}</span>
        <select value={value ?? ""} onChange={(e) => { const v = e.target.value || null; onChange(v, clean(byChild, v)); }}>
          {allowEmpty && <option value="">{emptyLabel}</option>}
          {!allowEmpty && !value && <option value="">—</option>}
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <span className="muted tiny">{has ? "tüm çocuklar (genel)" : "tüm çocuklar"}</span>
      </label>
      {!open ? (
        <button type="button" className="link-btn tiny" onClick={() => setOpen(true)}>＋ Çocuğa göre farklı</button>
      ) : (
        <div className="per-child-rows">
          {fam.children.map((c) => (
            <label key={c.id} className="row gap-xs" style={{ alignItems: "center" }}>
              <span className="dot" style={{ background: c.color, marginTop: 0 }} />
              <span className="small per-child-name">{c.name}</span>
              <select value={byChild[c.id] ?? ""} onChange={(e) => {
                const n = { ...byChild };
                if (e.target.value) n[c.id] = e.target.value; else delete n[c.id];
                onChange(value, clean(n, value));
              }}>
                <option value="">genel: {value ? options.find((o) => o.id === value)?.label ?? "—" : emptyLabel}</option>
                {options.filter((o) => o.id !== value).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export const orbitOptions = (ps: { id: string; name: string; icon: string | null }[]): PickOption[] =>
  ps.map((p) => ({ id: p.id, label: `${p.icon ?? "🧩"} ${p.name}` }));
