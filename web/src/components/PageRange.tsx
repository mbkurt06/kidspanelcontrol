/** Test için kitap sayfa aralığı: yalnızca bu sayfalardaki sorular gelir (boş = sınır yok) */
export type Pages = { from?: number | null; to?: number | null } | null | undefined;

export function inPages(page: string | number | null | undefined, p: Pages): boolean {
  if (!p || (p.from == null && p.to == null)) return true;
  const n = Number(page);
  if (page == null || page === "" || !Number.isFinite(n)) return false;
  return (p.from == null || n >= p.from) && (p.to == null || n <= p.to);
}

export function PageRange({ value, onChange, pages }: { value: Pages; onChange: (v: Pages) => void; pages: number[] }) {
  const min = pages.length ? Math.min(...pages) : null, max = pages.length ? Math.max(...pages) : null;
  const num = (s: string) => (s.trim() === "" ? null : Math.max(0, Math.round(Number(s)) || 0));
  const set = (k: "from" | "to", s: string) => {
    const v = { from: value?.from ?? null, to: value?.to ?? null, [k]: num(s) };
    onChange(v.from == null && v.to == null ? null : v);
  };
  return (
    <div className="field"><span>Kitap sayfaları <span className="muted tiny">(çocuğun işlediği yere kadar; boş bırakırsan hepsi)</span></span>
      <div className="row gap-xs" style={{ alignItems: "center" }}>
        <span className="small">S.</span>
        <input type="number" inputMode="numeric" style={{ width: 80 }} value={value?.from ?? ""} placeholder={min != null ? String(min) : "baş"} onChange={(e) => set("from", e.target.value)} aria-label="İlk sayfa" />
        <span className="small">–</span>
        <input type="number" inputMode="numeric" style={{ width: 80 }} value={value?.to ?? ""} placeholder={max != null ? String(max) : "son"} onChange={(e) => set("to", e.target.value)} aria-label="Son sayfa" />
        {(value?.from != null || value?.to != null) && <button type="button" className="btn ghost small" onClick={() => onChange(null)}>Temizle</button>}
      </div>
      {min != null && <span className="muted tiny">Seçili konularda sorular S. {min}–{max} arasında.</span>}
    </div>
  );
}
