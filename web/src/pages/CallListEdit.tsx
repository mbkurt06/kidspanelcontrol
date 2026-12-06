import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useFamily } from "../lib/family";
import { errorText, supabase } from "../lib/supabase";
import { normSettings, numKey, useCallLists } from "../lib/calls";
import { Icon } from "../components/Icon";
import { Info } from "../components/Info";

type Contact = { id: string; child_id: string; name: string; number: string };

/** Arama listesi: ad, kişiler (elle ya da çocuğun rehberinden) */
export default function CallListEdit() {
  const { id } = useParams();
  const fam = useFamily();
  const nav = useNavigate();
  const { lists, members, reload } = useCallLists();
  const list = lists.find((l) => l.id === id);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("");
  const [nu, setNu] = useState({ name: "", number: "" });
  const [pick, setPick] = useState<string | null>(null);
  const [book, setBook] = useState<Contact[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (list) { setName(list.name); setIcon(list.icon ?? ""); } }, [list?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const mine = members.filter((m) => m.list_id === id);
  const have = new Set(mine.map((m) => numKey(m.number)));

  useEffect(() => {
    if (!pick) return;
    setSel(new Set());
    void supabase.from("child_contacts").select("*").eq("child_id", pick).order("name").then(({ data }) => setBook((data ?? []) as Contact[]));
  }, [pick]);
  const shown = useMemo(() => book.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()) || c.number.includes(q)), [book, q]);

  if (!list) return <div className="page"><p className="muted">Liste yükleniyor…</p></div>;

  const used = fam.children.map((c) => {
    const s = normSettings((c as unknown as { call_settings?: never }).call_settings);
    const w: string[] = [];
    if (s.in === "lists" && s.in_lists.includes(list.id)) w.push("onu arayabilir");
    if (s.out === "lists" && s.out_lists.includes(list.id)) w.push("arayabilir");
    if (s.kiosk_in_lists?.includes(list.id) || s.kiosk_out_lists?.includes(list.id)) w.push("tam kilitte");
    return w.length ? `${c.name}: ${w.join(", ")}` : null;
  }).filter(Boolean);

  async function saveHead() {
    setErr("");
    const { error } = await supabase.from("call_lists").update({ name: name.trim() || "Liste", icon: icon.trim() || null }).eq("id", list!.id);
    if (error) return setErr(errorText(error));
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
    void reload();
  }
  async function addRows(rows: { name: string; number: string }[]) {
    setErr("");
    const fresh = rows.filter((r) => r.name.trim() && numKey(r.number).length >= 5 && !have.has(numKey(r.number)));
    if (!fresh.length) return setErr(rows.length ? "Bu numaralar zaten listede ya da geçersiz." : "");
    const { error } = await supabase.from("call_list_members").insert(fresh.map((r) => ({ family_id: fam.familyId, list_id: list!.id, name: r.name.trim(), number: r.number.trim() })));
    if (error) return setErr(errorText(error));
    void reload();
  }
  async function removeMember(mid: string) {
    await supabase.from("call_list_members").delete().eq("id", mid);
    void reload();
  }
  async function removeList() {
    if (!confirm(`"${list!.name}" silinsin mi? Seçili olduğu çocuklarda bu listedeki kişiler artık izinli olmaz.`)) return;
    const { error } = await supabase.from("call_lists").delete().eq("id", list!.id);
    if (error) return setErr(errorText(error));
    nav("/rules");
  }

  return (
    <div className="page">
      <header className="page-head">
        <Link to="/rules" className="icon-btn" aria-label="Geri"><Icon name="back" /></Link>
        <h1>Arama listesi</h1>
        <span />
      </header>
      {err && <p className="error">{err}</p>}
      <div className="card">
        <div className="row gap-s">
          <input className="mini" style={{ width: 52, textAlign: "center", fontSize: 20 }} value={icon} maxLength={4} placeholder="📞" onChange={(e) => setIcon(e.target.value)} aria-label="Simge" />
          <input className="grow" value={name} onChange={(e) => setName(e.target.value)} aria-label="Ad" />
          <button className="btn small" onClick={saveHead}>{saved ? "Kaydedildi" : "Kaydet"}</button>
        </div>
        {used.length > 0 && <p className="muted tiny" style={{ margin: 0 }}>Kullanılıyor: {used.join(" · ")}</p>}
      </div>

      <div className="card">
        <h2>👥 Kişiler <span className="muted small">({mine.length})</span></h2>
        {!mine.length && <p className="muted small">Henüz kimse yok.</p>}
        {mine.map((m) => (
          <div key={m.id} className="call-contact">
            <div className="grow"><b>{m.name}</b><div className="muted small">{m.number}</div></div>
            <button className="icon-btn" aria-label="Çıkar" onClick={() => removeMember(m.id)}>✕</button>
          </div>
        ))}
        <div className="row gap-s wrap">
          <input placeholder="Ad" value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} />
          <input placeholder="Numara (+49 151 …)" inputMode="tel" value={nu.number} onChange={(e) => setNu({ ...nu, number: e.target.value })} />
          <button className="btn small" onClick={async () => { await addRows([nu]); setNu({ name: "", number: "" }); }}>＋ Ekle</button>
        </div>
      </div>

      <div className="card">
        <h2>📒 Rehberden seç <Info>Çocuğun telefonundaki rehber (telefon güncellendikten sonra en geç 30 dk içinde gelir). Seçtiklerin bu listeye eklenir.</Info></h2>
        <div className="chips">
          {fam.children.map((c) => (
            <button key={c.id} className={`chip-btn ${pick === c.id ? "on" : ""}`} onClick={() => setPick(pick === c.id ? null : c.id)}>
              <span className="dot" style={{ background: c.color, marginTop: 0 }} /> {c.name}
            </button>
          ))}
        </div>
        {pick && (
          <div className="stack-s">
            <input className="search" placeholder="Ara" value={q} onChange={(e) => setQ(e.target.value)} />
            {!book.length && <p className="muted small">Bu telefonun rehberi henüz gelmedi.</p>}
            <div className="book-list">
              {shown.map((c) => {
                const inList = have.has(numKey(c.number));
                return (
                  <label key={c.id} className={`book-row ${inList ? "muted" : ""}`}>
                    <input type="checkbox" disabled={inList} checked={inList || sel.has(c.id)} onChange={(e) => {
                      const n = new Set(sel);
                      if (e.target.checked) n.add(c.id); else n.delete(c.id);
                      setSel(n);
                    }} />
                    <span className="grow">{c.name}</span>
                    <span className="muted tiny">{c.number}</span>
                  </label>
                );
              })}
            </div>
            <button className="btn small" disabled={!sel.size} onClick={async () => { await addRows(book.filter((c) => sel.has(c.id))); setSel(new Set()); }}>Seçilenleri ekle ({sel.size})</button>
          </div>
        )}
      </div>
      <button className="btn ghost danger-text" onClick={removeList}>Listeyi sil</button>
    </div>
  );
}
