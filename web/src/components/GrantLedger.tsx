import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { minutesText, todayISO } from "../lib/util";
import { mins, nowBerlin } from "../lib/sections";

type G = {
  id: string; minutes: number; carry_to: string | null; note: string | null; vault: boolean; source: string | null;
  window_start: string | null; window_end: string | null; valid_on: string | null; use_mode: string | null; created_at: string; settled_at: string | null;
};

const hm = (t: string | null) => (t ? t.slice(0, 5) : "");
const at = (iso: string) => {
  const d = new Date(iso);
  const t = d.toLocaleTimeString("tr-TR", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });
  const day = d.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  return day === todayISO() ? t : `${d.toLocaleDateString("tr-TR", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit" })} ${t}`;
};
type Item = { id: string; time: string; what: string; state: string; cls: string; task: boolean };
function Section({ title, items, open, toggle }: { title: string; items: Item[]; open: boolean; toggle: () => void }) {
  if (!items.length) return null;
  return (
    <div className="stack-s">
      <button type="button" className="row between small" onClick={toggle} aria-expanded={open}
        style={{ background: "none", border: 0, padding: 0, color: "inherit", font: "inherit", cursor: "pointer", width: "100%", textAlign: "left" }}>
        <b>{title} <span className="muted">({items.length})</span></b>
        <span className="muted" aria-hidden>{open ? "▾" : "▸"}</span>
      </button>
      {open && items.map((x) => (
        <div key={x.id} className="stack" style={{ gap: 0 }}>
          <span className="small"><span className="muted">{x.time}</span> {x.what}</span>
          <span className={`tiny ${x.cls}`}>{x.state}</span>
        </div>
      ))}
    </div>
  );
}

/** Bugün verilen süreler: her biri telefona ulaştı mı, ne kadarı kullanıldı, kalan, neden yansımadı */
export function GrantLedger({ childId, phoneAt, used, remaining }: { childId: string; phoneAt: string | null; used: Record<string, number> | null; remaining: number | null }) {
  const [rows, setRows] = useState<G[] | null>(null);
  const [reds, setReds] = useState<{ id: string; minutes: number; from_grants: number; to_phone: number; created_at: string }[]>([]);
  const [openManual, setOpenManual] = useState(true);
  const [openTask, setOpenTask] = useState(false);
  useEffect(() => {
    let live = true;
    const today = todayISO();
    supabase.from("time_grants")
      .select("id,minutes,carry_to,note,vault,source,window_start,window_end,valid_on,use_mode,created_at,settled_at")
      .eq("child_id", childId).or(`valid_on.eq.${today},and(vault.eq.true,created_at.gte.${today}T00:00:00+01:00)`)
      .order("created_at")
      .then(({ data }) => { if (live) setRows((data ?? []) as G[]); });
    supabase.from("time_reductions").select("id,minutes,from_grants,to_phone,created_at")
      .eq("child_id", childId).gte("created_at", `${today}T00:00:00+01:00`).order("created_at")
      .then(({ data }) => { if (live) setReds((data ?? []) as typeof reds); });
    return () => { live = false; };
  }, [childId, phoneAt]);
  if (!rows) return <span className="muted tiny">Süreler yükleniyor…</span>;
  // gece yarısından sonraki devam parçaları (05:00'e kadar) ayrı satır olmasın
  const carry = new Set(rows.map((r) => r.carry_to).filter(Boolean));
  const list = rows.filter((r) => !carry.has(r.id) && !(r.minutes === 0 && !r.note?.startsWith("Geçici açma")));
  if (!list.length && !reds.length) return <span className="muted tiny">Bugün süre verilmedi.</span>;
  const nowM = nowBerlin().minute;
  let sumLeft = 0;
  const items = list.map((r) => {
    // Telefon bildirimi süre verildikten en az 1 dk sonra geldiyse ya da süre kullanılmaya başlandıysa ulaştı say
    const reached = used?.[r.id] != null || (!!phoneAt && new Date(phoneAt).getTime() - new Date(r.created_at).getTime() >= 60e3);
    const u = used?.[r.id] ?? 0;
    const endM = r.window_end ? (r.window_end.startsWith("23:59") ? 1440 : mins(r.window_end)) : 1440;
    const startM = r.window_start ? mins(r.window_start) : 0;
    const clock = r.use_mode === "clock" || r.note?.startsWith("Geçici açma");
    const what = r.note?.startsWith("Geçici açma")
      ? `🔓 Kilit açma ${hm(r.window_start)}–${r.carry_to ? "gece" : hm(r.window_end)}`
      : `${r.minutes < 0 ? "➖" : "⏱"} ${r.minutes < 0 ? "" : "+"}${minutesText(Math.abs(r.minutes))}${r.source === "task" ? ` · ${r.note ?? "görev"}` : r.note ? ` · ${r.note}` : " · elle verildi"}`;
    let state: string; let cls = "muted";
    if (r.vault) { state = "🏦 kasada (kullanılamaz, sonra aktarılır)"; cls = "warn-text"; }
    else if (r.settled_at && !clock && u < r.minutes) { state = "süresi doldu / kapatıldı"; }
    else if (!reached) { state = "⏳ henüz telefona ulaşmadı (telefon bağlanınca gelir)"; cls = "warn-text"; }
    else if (clock) { state = nowM >= endM ? "bitti" : nowM < startM ? `${hm(r.window_start)}'te başlar` : "✓ telefonda · şu an açık"; cls = nowM < endM ? "good-text" : "muted"; }
    else if (r.minutes < 0) { state = "kesildi"; }
    else {
      const left = Math.max(0, r.minutes - u);
      if (nowM >= endM && left > 0) state = `✓ telefona ulaştı · ${minutesText(u)} kullanıldı · kalan ${minutesText(left)} süresi geçti`;
      else { state = `✓ telefona ulaştı · ${minutesText(u)} kullanıldı · ${left > 0 ? `${minutesText(left)} kaldı` : "bitti"}`; sumLeft += left; }
      cls = left > 0 ? "good-text" : "muted";
    }
    const task = r.source === "task" || r.vault || !!r.note?.startsWith("Kullanılmayan süre");
    return { id: r.id, time: at(r.created_at), what, state, cls, task, sort: r.created_at };
  });
  // Eksi verilen süreler (çarktan düşülen)
  for (const r of reds) {
    const parts = [r.from_grants > 0 ? `${minutesText(r.from_grants)} verilen sürelerden geri alındı` : "", r.to_phone > 0 ? `${minutesText(r.to_phone)} telefondaki süreden düşüldü` : ""].filter(Boolean);
    items.push({ id: `red-${r.id}`, time: at(r.created_at), what: `➖ −${minutesText(r.minutes)} · elle düşüldü`, state: parts.join(" · ") || "düşüldü", cls: "bad-text", task: false, sort: r.created_at });
  }
  items.sort((a, b) => (a.sort < b.sort ? 1 : -1));
  return (
    <div className="stack-s">
      <b className="small">⏱ Bugün verilen süreler</b>
      <Section title="✋ Elle verdiklerim / düştüklerim" items={items.filter((x) => !x.task)} open={openManual} toggle={() => setOpenManual((v) => !v)} />
      <Section title="⭐ Görevlerden kazandıkları" items={items.filter((x) => x.task)} open={openTask} toggle={() => setOpenTask((v) => !v)} />
      <span className="tiny muted">
        Verilen sürelerden kalan: {minutesText(sumLeft)}{remaining != null ? ` · telefonun bildirdiği kalan: ${minutesText(remaining)}` : ""}
        {remaining != null && Math.abs(remaining - sumLeft) > 2 ? " (fark: günlük hak, uygulama sınırları ya da henüz ulaşmamış süreler)" : ""}
      </span>
    </div>
  );
}
