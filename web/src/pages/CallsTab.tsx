import { useCallback, useEffect, useState } from "react";
import { useFamily } from "../lib/family";
import { errorText, supabase } from "../lib/supabase";
import { Info } from "../components/Info";

type Contact = { id: string; child_id: string; name: string; number: string; call_out: boolean; call_in: boolean };
type LogRow = { id: string; at: string; direction: "in" | "out"; number: string | null; name: string | null; duration_sec: number | null; status: "ok" | "blocked" | "missed" | "rejected" };
type CallSettings = { out: "all" | "allowed" | "off"; in: "all" | "allowed" | "off" };

const key = (n: string) => n.replace(/\D/g, "").slice(-9);
const dt = (s: string) => new Date(s).toLocaleString("tr-TR", { weekday: "short", hour: "2-digit", minute: "2-digit" });

/** Çocuk sayfası → Aramalar: izinli kişiler, gelen / giden kuralı, arama geçmişi */
export default function CallsTab({ childId }: { childId: string }) {
  const fam = useFamily();
  const child = fam.children.find((c) => c.id === childId);
  const st = fam.statuses[childId] as unknown as { caps?: { call_screening?: boolean; call_redirect?: boolean } } | undefined;
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [log, setLog] = useState<LogRow[]>([]);
  const [cs, setCs] = useState<CallSettings>({ out: "all", in: "all" });
  const [nu, setNu] = useState({ name: "", number: "", all: false });
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const [c, l, ch] = await Promise.all([
      supabase.from("call_contacts").select("*").eq("child_id", childId).order("name"),
      supabase.from("call_log").select("*").eq("child_id", childId).gte("at", new Date(Date.now() - 7 * 86400_000).toISOString()).order("at", { ascending: false }).limit(200),
      supabase.from("children").select("call_settings").eq("id", childId).maybeSingle(),
    ]);
    setContacts((c.data ?? []) as Contact[]);
    setLog((l.data ?? []) as LogRow[]);
    const s = (ch.data as { call_settings?: CallSettings } | null)?.call_settings;
    if (s) setCs({ out: s.out ?? "all", in: s.in ?? "all" });
  }, [childId]);
  useEffect(() => { void load(); }, [load]);

  async function saveSettings(n: CallSettings) {
    setErr("");
    if (n.in === "allowed" && !contacts.some((c) => c.call_in) && !confirm("İzinli kişi listesi boş: kimse arayamaz (sen de). Yine de açılsın mı?")) return;
    setCs(n);
    const { error } = await supabase.from("children").update({ call_settings: n }).eq("id", childId);
    if (error) setErr(errorText(error));
  }

  async function add(name = nu.name, number = nu.number, all = nu.all) {
    setErr("");
    if (!name.trim() || key(number).length < 5) return setErr("Ad ve geçerli bir numara yaz.");
    const ids = all ? fam.children.map((c) => c.id) : [childId];
    const rows = [];
    for (const id of ids) {
      const { data } = await supabase.from("call_contacts").select("id, number").eq("child_id", id);
      if ((data ?? []).some((x) => key(x.number) === key(number))) continue;
      rows.push({ child_id: id, family_id: fam.familyId, name: name.trim(), number: number.trim(), call_out: true, call_in: true });
    }
    if (rows.length) {
      const { error } = await supabase.from("call_contacts").insert(rows);
      if (error) return setErr(errorText(error));
    }
    setNu({ name: "", number: "", all: false });
    void load();
  }

  async function patch(c: Contact, p: Partial<Contact>) {
    setContacts(contacts.map((x) => (x.id === c.id ? { ...x, ...p } : x)));
    const { error } = await supabase.from("call_contacts").update(p).eq("id", c.id);
    if (error) setErr(errorText(error));
  }
  async function remove(c: Contact) {
    if (!confirm(`${c.name} listeden çıkarılsın mı?`)) return;
    await supabase.from("call_contacts").delete().eq("id", c.id);
    void load();
  }

  const restricted = cs.in !== "all" || cs.out !== "all";
  const missing = restricted && st?.caps && ((cs.in !== "all" && !st.caps.call_screening) || (cs.out !== "all" && !st.caps.call_redirect));
  const known = (n: string | null) => !!n && contacts.some((c) => key(c.number) === key(n));

  return (
    <div className="stack">
      {err && <p className="error">{err}</p>}
      {missing && (
        <div className="card warn-card">
          <b>⚠️ Telefonda izin bekleniyor</b>
          <p className="small muted" style={{ margin: 0 }}>{child?.name} telefonunda Orbit'in ana ekranında “Arama izni gerekli → İzin ver” deyip açılan pencerede Orbit'i seçmelisin. İzin verilene kadar aramalar kısıtlanmaz.</p>
        </div>
      )}

      <div className="card">
        <h2>Kurallar <Info>Kısıt sadece normal telefon aramalarında geçerli; WhatsApp aramaları uygulama kurallarıyla yönetilir. Acil numaralar (112, 110…) her zaman aranabilir. Liste telefonda kayıtlı, internet olmasa da çalışır.</Info></h2>
        <label className="field">
          <span>Çocuğu kimler arayabilir (gelen)</span>
          <select value={cs.in} onChange={(e) => saveSettings({ ...cs, in: e.target.value as CallSettings["in"] })}>
            <option value="allowed">Sadece izinli kişiler</option>
            <option value="all">Herkes</option>
            <option value="off">Kimse</option>
          </select>
        </label>
        <label className="field">
          <span>Çocuk kimleri arayabilir (giden)</span>
          <select value={cs.out} onChange={(e) => saveSettings({ ...cs, out: e.target.value as CallSettings["out"] })}>
            <option value="allowed">Sadece izinli kişiler</option>
            <option value="all">Herkesi</option>
            <option value="off">Kimseyi (sadece acil)</option>
          </select>
        </label>
        <p className="muted tiny" style={{ margin: 0 }}>Listede olmayan biri ararsa telefon çalmaz; çocuk listede olmayan birini ararsa arama başlamaz. Engellenenler aşağıda ve bildirimlerde görünür.</p>
      </div>

      <div className="card">
        <h2>👥 İzinli kişiler</h2>
        {!contacts.length && <p className="muted small">Henüz kimse yok. Önce kendini ve eşini ekle.</p>}
        {contacts.map((c) => (
          <div key={c.id} className="call-contact">
            <div className="grow">
              <b>{c.name}</b>
              <div className="muted small">{c.number}</div>
            </div>
            <label className="row gap-xs small"><input type="checkbox" checked={c.call_out} onChange={(e) => patch(c, { call_out: e.target.checked })} /> arayabilir</label>
            <label className="row gap-xs small"><input type="checkbox" checked={c.call_in} onChange={(e) => patch(c, { call_in: e.target.checked })} /> onu arayabilir</label>
            <button className="icon-btn" aria-label="Sil" onClick={() => remove(c)}>✕</button>
          </div>
        ))}
        <div className="stack-s">
          <div className="row gap-s wrap">
            <input placeholder="Ad (ör. Anne)" value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} />
            <input placeholder="Numara (+49 151 …)" inputMode="tel" value={nu.number} onChange={(e) => setNu({ ...nu, number: e.target.value })} />
          </div>
          {fam.children.length > 1 && (
            <label className="row gap-s small"><input type="checkbox" checked={nu.all} onChange={(e) => setNu({ ...nu, all: e.target.checked })} /> Bütün çocuklara ekle</label>
          )}
          <button className="btn small" onClick={() => add()}>＋ Kişi ekle</button>
        </div>
      </div>

      <div className="card">
        <h2>📋 Arama geçmişi <span className="muted small">(son 7 gün)</span></h2>
        {!log.length && <p className="muted small">Henüz kayıt yok. Telefon güncellenince aramalar burada görünür.</p>}
        {log.map((r) => (
          <div key={r.id} className="call-log-row">
            <span className="muted small">{dt(r.at)}</span>
            <span>{r.direction === "in" ? "↙" : "↗"}</span>
            <span className="grow">{r.name || r.number || "Gizli numara"}{r.name && r.number ? <span className="muted tiny"> · {r.number}</span> : null}</span>
            <span className="small">
              {r.status === "blocked" ? "🚫 engellendi" : r.status === "missed" ? "cevapsız" : r.status === "rejected" ? "reddedildi" : r.duration_sec ? `${Math.max(1, Math.round(r.duration_sec / 60))} dk` : "✅"}
            </span>
            {r.status === "blocked" && r.number && !known(r.number) && (
              <button className="link-btn tiny" onClick={() => { const n = prompt("Bu numara için ad:", ""); if (n) void add(n, r.number!, false); }}>＋ izinli</button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
