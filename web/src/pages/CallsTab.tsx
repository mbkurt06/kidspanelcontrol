import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useFamily } from "../lib/family";
import { errorText, supabase } from "../lib/supabase";
import { normSettings, numKey, useCallLists, type CallSettings } from "../lib/calls";
import { Info } from "../components/Info";

type LogRow = { id: string; at: string; direction: "in" | "out"; number: string | null; name: string | null; duration_sec: number | null; status: "ok" | "blocked" | "missed" | "rejected" };

const dt = (s: string) => new Date(s).toLocaleString("tr-TR", { weekday: "short", hour: "2-digit", minute: "2-digit" });

/** Çocuk sayfası → Aramalar: gelen / giden için arama listeleri, tam kilitte ayrı listeler, arama geçmişi */
export default function CallsTab({ childId }: { childId: string }) {
  const fam = useFamily();
  const child = fam.children.find((c) => c.id === childId);
  const st = fam.statuses[childId] as unknown as { caps?: { call_screening?: boolean; call_redirect?: boolean } } | undefined;
  const { lists, members, reload } = useCallLists();
  const [log, setLog] = useState<LogRow[]>([]);
  const [cs, setCs] = useState<CallSettings>(normSettings(null));
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const [l, ch] = await Promise.all([
      supabase.from("call_log").select("*").eq("child_id", childId).gte("at", new Date(Date.now() - 7 * 86400_000).toISOString()).order("at", { ascending: false }).limit(200),
      supabase.from("children").select("call_settings").eq("id", childId).maybeSingle(),
    ]);
    setLog((l.data ?? []) as LogRow[]);
    setCs(normSettings((ch.data as { call_settings?: CallSettings } | null)?.call_settings));
  }, [childId]);
  useEffect(() => { void load(); }, [load]);

  const count = (ids: string[]) => members.filter((m) => ids.includes(m.list_id)).length;

  async function save(n: CallSettings) {
    setErr("");
    if (n.in === "lists" && !count(n.in_lists) && !confirm("Seçili listelerde kimse yok: kimse arayamaz (sen de). Yine de kaydedilsin mi?")) return;
    setCs(n);
    const { error } = await supabase.from("children").update({ call_settings: n }).eq("id", childId);
    if (error) setErr(errorText(error));
    else fam.reload();
  }
  const toggle = (k: "in_lists" | "out_lists" | "kiosk_in_lists" | "kiosk_out_lists", id: string) => {
    const cur = (cs[k] ?? []) as string[];
    void save({ ...cs, [k]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  };

  async function newList() {
    const { data, error } = await supabase.from("call_lists").insert({ family_id: fam.familyId, name: "Aile", icon: "👨‍👩‍👧", sort_order: lists.length }).select("id").single();
    if (error) return setErr(errorText(error));
    window.location.hash = `#/rules/calllist/${data.id}`;
  }
  async function addTo(listId: string, number: string) {
    const n = prompt("Bu numara için ad:", "");
    if (!n) return;
    const { error } = await supabase.from("call_list_members").insert({ family_id: fam.familyId, list_id: listId, name: n.trim(), number });
    if (error) return setErr(errorText(error));
    void reload();
  }

  const missing = st?.caps && ((cs.in !== "all" && !st.caps.call_screening) || (cs.out !== "all" && !st.caps.call_redirect));
  const known = (n: string | null) => !!n && members.some((m) => numKey(m.number) === numKey(n));

  const ListPick = ({ k }: { k: "in_lists" | "out_lists" | "kiosk_in_lists" | "kiosk_out_lists" }) => (
    <div className="chips">
      {lists.map((l) => (
        <button key={l.id} type="button" className={`chip-btn ${((cs[k] ?? []) as string[]).includes(l.id) ? "on" : ""}`} onClick={() => toggle(k, l.id)}>
          {l.icon ?? "📞"} {l.name} <span className="muted tiny">{members.filter((m) => m.list_id === l.id).length}</span>
        </button>
      ))}
      {!lists.length && <span className="muted small">Önce bir arama listesi oluştur.</span>}
    </div>
  );
  const Mode = ({ k, label, all, none }: { k: "in" | "out"; label: string; all: string; none: string }) => (
    <div className="stack-s">
      <label className="field">
        <span>{label}</span>
        <select value={cs[k]} onChange={(e) => save({ ...cs, [k]: e.target.value as CallSettings["in"] })}>
          <option value="lists">Seçili listelerdekiler</option>
          <option value="all">{all}</option>
          <option value="off">{none}</option>
        </select>
      </label>
      {cs[k] === "lists" && <ListPick k={k === "in" ? "in_lists" : "out_lists"} />}
    </div>
  );
  const kioskOwn = cs.kiosk_in_lists != null || cs.kiosk_out_lists != null;

  return (
    <div className="stack">
      {err && <p className="error">{err}</p>}
      {missing && (
        <div className="card warn-card">
          <b>⚠️ Telefonda izin bekleniyor</b>
          <p className="small muted" style={{ margin: 0 }}>{child?.name} telefonunda Orbit'in ana ekranında “Arama izni gerekli → İzin ver” deyip açılan pencerede Orbit'i seç. İzin verilene kadar aramalar kısıtlanmaz.</p>
        </div>
      )}

      <div className="card">
        <h2>Kurallar <Info>Kısıt sadece normal telefon aramalarında geçerli; WhatsApp aramaları uygulama kurallarıyla yönetilir. Acil numaralar (112, 110…) her zaman aranabilir. Listeler telefonda kayıtlı, internet olmasa da çalışır.</Info></h2>
        <Mode k="in" label="Çocuğu kimler arayabilir (gelen)" all="Herkes" none="Kimse" />
        <Mode k="out" label="Çocuk kimleri arayabilir (giden)" all="Herkesi" none="Kimseyi (sadece acil)" />
        <label className="row gap-s small" style={{ alignItems: "center" }}>
          <input type="checkbox" checked={kioskOwn} onChange={(e) => save({ ...cs, kiosk_in_lists: e.target.checked ? [...cs.in_lists] : null, kiosk_out_lists: e.target.checked ? [...cs.out_lists] : null })} />
          🔒 Tam kilitte farklı listeler
        </label>
        {kioskOwn && (
          <div className="stack-s" style={{ paddingLeft: 12 }}>
            <span className="muted small">Tam kilitte onu arayabilir</span>
            <ListPick k="kiosk_in_lists" />
            <span className="muted small">Tam kilitte arayabilir</span>
            <ListPick k="kiosk_out_lists" />
            <p className="muted tiny" style={{ margin: 0 }}>Sadece “Seçili listelerdekiler” açıkken geçerli. Tam kilitte telefon uygulamasının açılması “Kilit ekranı → Aramalar” ayarına bağlı.</p>
          </div>
        )}
      </div>

      <div className="card">
        <div className="row between"><h2>📞 Arama listeleri</h2><button className="btn small" onClick={newList}>＋ Yeni liste</button></div>
        {lists.map((l) => (
          <Link key={l.id} to={`/rules/calllist/${l.id}`} className="row between used-in-row">
            <span>{l.icon ?? "📞"} {l.name}</span>
            <span className="muted small">{members.filter((m) => m.list_id === l.id).length} kişi ›</span>
          </Link>
        ))}
        <p className="muted tiny" style={{ margin: 0 }}>Listeler bütün çocuklar için ortak; her çocukta hangilerinin geçerli olacağını yukarıdan seçersin.</p>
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
            {r.number && !known(r.number) && lists.length > 0 && (
              <select className="mini" value="" onChange={(e) => e.target.value && addTo(e.target.value, r.number!)} aria-label="Listeye ekle">
                <option value="">＋ listeye</option>
                {lists.map((l) => <option key={l.id} value={l.id}>{l.icon ?? "📞"} {l.name}</option>)}
              </select>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
