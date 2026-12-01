import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useFamily } from "../lib/family";
import { errorText, supabase } from "../lib/supabase";
import { KIOSK_SCREENS, type OrbitProfile } from "../lib/types";
import { Icon } from "../components/Icon";
import { Info } from "../components/Info";
import { ScreenPicker } from "../components/RuleEditor";
import { hhmm } from "../lib/util";

/** Orbit profili: adı olan "açık Orbit ekranları" listesi; bölümlere, kullanım profillerine ve tam kilide atanır */
export default function OrbitProfileEdit() {
  const { id } = useParams();
  const fam = useFamily();
  const nav = useNavigate();
  const orig = fam.orbitProfiles.find((p) => p.id === id);
  const [p, setP] = useState<OrbitProfile | undefined>(orig);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (orig && !p) setP(orig); }, [orig, p]);
  if (!p) return <div className="page"><p className="muted">Orbit profili bulunamadı.</p></div>;

  const kids = (by: Record<string, string> | undefined) =>
    Object.entries(by ?? {}).filter(([, v]) => v === p.id).map(([c]) => fam.children.find((x) => x.id === c)?.name).filter(Boolean).join(", ");
  const used: { key: string; text: string; to: string }[] = [];
  for (const s of fam.sections) {
    const general = s.orbit_profile_id === p.id;
    const some = kids(s.orbit_by_child);
    if (!general && !some) continue;
    const prof = fam.profiles.find((x) => x.id === s.profile_id)?.name ?? "Günlük program";
    used.push({ key: `s${s.id}`, text: `${prof} · ${s.name} ${hhmm(s.start_time)}–${hhmm(s.end_time)}${general ? "" : ` · ${some}`}`, to: `/rules/profile/${s.profile_id}` });
  }
  for (const m of fam.modes) {
    const general = m.orbit_profile_id === p.id;
    const some = kids(m.orbit_by_child);
    if (general || some) used.push({ key: `m${m.id}`, text: `Kullanım profili · ${m.name}${general ? "" : ` · ${some}`}`, to: `/rules/mode/${m.id}` });
  }
  const kioskKids = fam.children.filter((c) => c.kiosk_settings?.orbit_profile_id === p.id).map((c) => c.name);
  if (kioskKids.length) used.push({ key: "kiosk", text: `Tam kilit · ${kioskKids.length === fam.children.length ? "tüm çocuklar" : kioskKids.join(", ")}`, to: "/rules" });

  async function save() {
    setErr("");
    const { error } = await supabase.from("orbit_profiles").update({ name: p!.name.trim() || "Orbit profili", icon: p!.icon?.trim() || null, screens: p!.screens }).eq("id", p!.id);
    if (error) return setErr(errorText(error));
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
    fam.reload();
  }
  async function remove() {
    if (!confirm(`"${p!.name}" silinsin mi? Kullanıldığı yerlerde Orbit ekranları kısıtsız olur.`)) return;
    const { error } = await supabase.from("orbit_profiles").delete().eq("id", p!.id);
    if (error) return setErr(errorText(error));
    await fam.reload();
    nav("/rules");
  }

  return (
    <div className="page">
      <header className="page-head">
        <Link to="/rules" className="icon-btn" aria-label="Geri"><Icon name="back" /></Link>
        <h1>Orbit profili</h1>
        <span />
      </header>
      {err && <p className="error">{err}</p>}
      <div className="card">
        <div className="row gap-s">
          <input className="mini" style={{ width: 52, textAlign: "center", fontSize: 20 }} value={p.icon ?? ""} maxLength={4} placeholder="🧩" onChange={(e) => setP({ ...p, icon: e.target.value })} aria-label="Simge" />
          <input className="grow" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} aria-label="Ad" />
        </div>
        <h2>Açık ekranlar <Info>Bu profil geçerliyken çocuğun Orbit'inde sadece seçili ekranlar görünür. Aynı anda birden çok profil geçerliyse (ör. bölüm + kullanım profili) bir ekran ancak hepsinde açıksa görünür: kapalı her zaman kazanır. “Günüm” ekranı her zaman açık.</Info></h2>
        <ScreenPicker value={p.screens} onChange={(v) => setP({ ...p, screens: v })} />
        <div className="row gap-s">
          <button className="link-btn tiny" onClick={() => setP({ ...p, screens: KIOSK_SCREENS.map(([k]) => k) })}>Hepsini seç</button>
          <button className="link-btn tiny" onClick={() => setP({ ...p, screens: [] })}>Hiçbiri</button>
          <span className="muted tiny">{p.screens.length} / {KIOSK_SCREENS.length} ekran açık</span>
        </div>
      </div>
      <div className="card">
        <h2>🕘 Kullanıldığı yerler</h2>
        {!used.length && <p className="muted small">Henüz hiçbir yerde seçili değil. Günlük programdaki bir bölümde, bir kullanım profilinde ya da Tam kilit'te “Orbit profili” olarak seçebilirsin.</p>}
        {used.map((u) => (
          <Link key={u.key} to={u.to} className="row between used-in-row"><span>{u.text}</span><Icon name="chevron" size={16} /></Link>
        ))}
      </div>
      <button className="btn primary wide" onClick={save}>{saved ? "Kaydedildi" : "Kaydet"}</button>
      <button className="btn ghost danger-text" onClick={remove}>Profili sil</button>
    </div>
  );
}
