import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase, errorText } from "../lib/supabase";
import { ALL_SUBJECTS } from "../lib/subjects";

type Issue = { id: string; subject: string | null; deck_id: string | null; item_id: string | null; check_key: string; severity: "hata" | "uyarı"; message: string; status: string; found_at: string };
type Deck = { id: string; name: string; subject: string; unit_no: number | null; section_no: number | null };
type Item = { id: string; type: string; data: Record<string, unknown> };

const subjLabel = (c: string | null) => ALL_SUBJECTS.find((x) => x.code === c)?.label ?? c ?? "?";
const preview = (it?: Item) => {
  if (!it) return "";
  const d = it.data as Record<string, string>;
  return [d.title, d.q, d.s, d.term, d.text, d.expr, d.answer != null && typeof d.answer !== "object" ? `→ ${d.answer}` : ""].filter(Boolean).join(" · ").slice(0, 220);
};

/** 🔍 İçerik denetimi: kitap içeriği ve öğrenme yolu için otomatik kontroller (sunucuda orbit.run_content_audit) */
export default function ContentAudit() {
  const [issues, setIssues] = useState<Issue[]>([]);
  const [decks, setDecks] = useState<Record<string, Deck>>({});
  const [items, setItems] = useState<Record<string, Item>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [show, setShow] = useState<"open" | "ignored" | "fixed">("open");
  const [last, setLast] = useState<string | null>(null);

  async function load() {
    const { data, error } = await supabase.from("content_issues").select("*").eq("status", show).order("found_at", { ascending: false }).limit(1000);
    if (error) return setErr(errorText(error));
    const list = (data ?? []) as Issue[];
    setIssues(list);
    const dIds = [...new Set(list.map((x) => x.deck_id).filter(Boolean))] as string[];
    const iIds = [...new Set(list.map((x) => x.item_id).filter(Boolean))] as string[];
    if (dIds.length) {
      const { data: ds } = await supabase.from("vocab_decks").select("id,name,subject,unit_no,section_no").in("id", dIds);
      setDecks(Object.fromEntries(((ds ?? []) as Deck[]).map((d) => [d.id, d])));
    }
    for (let i = 0; i < iIds.length; i += 200) {
      const { data: its } = await supabase.from("study_items").select("id,type,data").in("id", iIds.slice(i, i + 200));
      setItems((m) => ({ ...m, ...Object.fromEntries(((its ?? []) as Item[]).map((x) => [x.id, x])) }));
    }
  }
  useEffect(() => { load(); }, [show]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run() {
    setBusy(true); setErr(null);
    const { data, error } = await supabase.rpc("run_content_audit", { p_subject: null });
    setBusy(false);
    if (error) return setErr(errorText(error));
    const r = data as { open: number; found: number };
    setLast(`Denetim bitti · ${r.open} açık sorun`);
    load();
  }
  async function setStatus(i: Issue, status: "ignored" | "open") {
    await supabase.from("content_issues").update({ status, resolved_at: status === "ignored" ? new Date().toISOString() : null }).eq("id", i.id);
    setIssues((l) => l.filter((x) => x.id !== i.id));
  }

  const groups = useMemo(() => {
    const m = new Map<string, Issue[]>();
    for (const i of issues) { const k = `${i.subject ?? ""}|${i.deck_id ?? ""}`; m.set(k, [...(m.get(k) ?? []), i]); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [issues]);
  const nErr = issues.filter((i) => i.severity === "hata").length;

  return (
    <div className="stack">
      <header className="page-head"><h1>🔍 İçerik denetimi</h1></header>
      <div className="card stack-s">
        <span className="small">Bütün derslerin soruları ve öğrenme yolu kartları otomatik kontrol edilir: hesaplar tutuyor mu, doğru cevap seçeneklerde var mı, yanlış şıklardan biri aslında doğru mu, aynı soru iki kez var mı, kural kartının örnekleri ve alıştırmaları bulunuyor mu.</span>
        <div className="row gap-s" style={{ alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn" disabled={busy} onClick={run}>{busy ? "Kontrol ediliyor…" : "▶ Denetimi çalıştır"}</button>
          {(["open", "ignored", "fixed"] as const).map((k) => (
            <button key={k} type="button" className={`chip-btn ${show === k ? "on" : ""}`} onClick={() => setShow(k)}>{k === "open" ? "Açık" : k === "ignored" ? "Yoksayılan" : "Düzelen"}</button>
          ))}
        </div>
        {last && <span className="small good-text">{last}</span>}
        {err && <span className="small danger-text">{err}</span>}
        {show === "open" && <span className="small">{issues.length ? `${nErr} hata · ${issues.length - nErr} uyarı` : "Açık sorun yok."}</span>}
      </div>
      {groups.map(([k, list]) => {
        const d = list[0].deck_id ? decks[list[0].deck_id] : undefined;
        return (
          <div key={k} className="card stack-s">
            <b>{subjLabel(list[0].subject)} · {d?.name ?? "?"}</b>
            {list.map((i) => (
              <div key={i.id} className="stack" style={{ gap: 2, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                <span className={`small ${i.severity === "hata" ? "danger-text" : "warn-text"}`}>{i.severity === "hata" ? "✗" : "⚠"} {i.message}</span>
                {i.item_id && <span className="tiny muted">{items[i.item_id]?.type} · {preview(items[i.item_id])}</span>}
                {show === "open" ? <button type="button" className="pill-btn" style={{ alignSelf: "flex-start" }} onClick={() => setStatus(i, "ignored")}>Yoksay</button>
                  : show === "ignored" ? <button type="button" className="pill-btn" style={{ alignSelf: "flex-start" }} onClick={() => setStatus(i, "open")}>Geri al</button> : null}
              </div>
            ))}
          </div>
        );
      })}
      <span className="muted tiny">Hataları düzeltmek için Claude'a "içerik denetimindeki hataları düzelt" demen yeterli. <Link to="/lessons">‹ Ders</Link></span>
    </div>
  );
}
