import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useFamily } from "../lib/family";
import { errorText, supabase } from "../lib/supabase";
import { sendCommand } from "../lib/actions";
import { ago, loadLeaflet, placeAt, useLastLocations, type Loc, type LocRule, type Place } from "../lib/locations";
import { Icon } from "../components/Icon";
import { Info } from "../components/Info";

/** Konumlar: haritada çocukların son konumu, şimdi bul, canlı izle, bugünün rotası, yerler (ev, okul…) */
export default function Locations() {
  const fam = useFamily();
  const [params, setParams] = useSearchParams();
  const sel = params.get("child") && fam.children.some((c) => c.id === params.get("child")) ? params.get("child")! : "all";
  const kids = sel === "all" ? fam.children : fam.children.filter((c) => c.id === sel);
  const today = new Date().toLocaleDateString("sv-SE");
  const [day, setDay] = useState(today);
  const [liveUntil, setLiveUntil] = useState<Record<string, number>>({});
  const live = Object.values(liveUntil).some((t) => t > Date.now());
  const { last, places, setPlaces } = useLastLocations(kids.map((c) => c.id), live ? 5_000 : 30_000);
  const route = sel === "all" ? null : sel;
  const [path, setPath] = useState<Loc[]>([]);
  const [asking, setAsking] = useState<Record<string, number>>({});
  // Alan çizimi: daire (merkeze dokun) ya da serbest alan (köşelere sırayla dokun)
  const [adding, setAdding] = useState<null | { lat: number; lng: number }>(null);
  const [drawMode, setDrawMode] = useState<null | "circle" | "polygon">(null);
  const [poly, setPoly] = useState<[number, number][]>([]);
  const pickMode = drawMode != null;
  const [draft, setDraft] = useState({ name: "", icon: "🏠", radius: 150 });
  const [err, setErr] = useState("");
  const [mapErr, setMapErr] = useState("");
  const box = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const map = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const layer = useRef<any>(null);
  const fitted = useRef(false);
  const pickRef = useRef(drawMode);
  pickRef.current = drawMode;

  // Harita kur
  useEffect(() => {
    let off = false;
    loadLeaflet().then((L) => {
      if (off || !box.current || map.current) return;
      map.current = L.map(box.current, { zoomControl: true }).setView([51.1, 10.4], 6);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map.current);
      layer.current = L.layerGroup().addTo(map.current);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      map.current.on("click", (e: any) => {
        const pt = { lat: e.latlng.lat, lng: e.latlng.lng };
        if (pickRef.current === "circle") { setAdding(pt); setDrawMode(null); }
        else if (pickRef.current === "polygon") setPoly((v) => [...v, [pt.lat, pt.lng]]);
      });
    }).catch((e) => setMapErr(String(e.message ?? e)));
    return () => { off = true; };
  }, []);

  // Seçilen günün rotası (tek çocuk seçiliyken)
  useEffect(() => {
    if (!route) { setPath([]); return; }
    const start = new Date(`${day}T00:00:00`);
    const end = new Date(start.getTime() + 86400_000);
    void supabase.from("child_locations").select("*").eq("child_id", route).gte("at", start.toISOString()).lt("at", end.toISOString()).order("at").limit(3000)
      .then(({ data }) => setPath((data ?? []) as Loc[]));
  }, [route, day, day === today ? last : null]); // eslint-disable-line react-hooks/exhaustive-deps
  // Çocuk değişince harita ona odaklansın
  useEffect(() => { fitted.current = false; }, [sel]);

  // Çiz
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const L = (window as any).L;
    if (!L || !map.current || !layer.current) return;
    layer.current.clearLayers();
    if (poly.length) {
      L.polyline(poly, { color: "#f59e0b", weight: 2, dashArray: "4 4" }).addTo(layer.current);
      for (const v of poly) L.circleMarker(v, { radius: 4, color: "#f59e0b", fillOpacity: 1 }).addTo(layer.current);
    }
    if (adding && !poly.length) L.circle([adding.lat, adding.lng], { radius: draft.radius, color: "#f59e0b", weight: 2, fillOpacity: 0.1 }).addTo(layer.current);
    for (const p of places) {
      if (p.kind === "polygon" && p.polygon?.length) L.polygon(p.polygon, { color: "#8b7cf6", weight: 1, fillOpacity: 0.08 }).addTo(layer.current);
      else L.circle([p.lat, p.lng], { radius: p.radius_m, color: "#8b7cf6", weight: 1, fillOpacity: 0.08 }).addTo(layer.current);
      L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "place-pin", html: `<span>${p.icon ?? "📍"}</span>`, iconSize: [26, 26] }) })
        .bindTooltip(p.name).addTo(layer.current);
    }
    if (path.length > 1) {
      const c = kids.find((k) => k.id === route)?.color ?? "#8b7cf6";
      L.polyline(path.map((x) => [x.lat, x.lng]), { color: c, weight: 4, opacity: 0.7 }).addTo(layer.current);
      for (const x of path) L.circleMarker([x.lat, x.lng], { radius: 3, color: c, weight: 1, fillOpacity: 0.8 }).bindTooltip(new Date(x.at).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })).addTo(layer.current);
    }
    const pts: [number, number][] = [];
    for (const c of kids) {
      const l = last[c.id];
      if (!l) continue;
      pts.push([l.lat, l.lng]);
      if (l.accuracy) L.circle([l.lat, l.lng], { radius: l.accuracy, color: c.color, weight: 1, fillOpacity: 0.12 }).addTo(layer.current);
      L.marker([l.lat, l.lng], {
        icon: L.divIcon({ className: "kid-pin", html: `<span style="background:${c.color}">${c.name.slice(0, 1)}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] }),
      }).bindTooltip(`${c.name} · ${ago(l.at)}`).addTo(layer.current);
    }
    if (!fitted.current && pts.length) {
      fitted.current = true;
      if (pts.length === 1) map.current.setView(pts[0], 15);
      else map.current.fitBounds(pts, { padding: [40, 40], maxZoom: 16 });
    }
  }, [last, places, path, kids, route, poly, adding, draft.radius]);

  // Şimdi bul cevabı gelince "bekleniyor" kalksın
  useEffect(() => {
    const n = { ...asking };
    let ch = false;
    for (const [id, t] of Object.entries(asking)) {
      const l = last[id];
      if ((l && new Date(l.at).getTime() >= t - 5000) || Date.now() - t > 90_000) { delete n[id]; ch = true; }
    }
    if (ch) setAsking(n);
  }, [last]); // eslint-disable-line react-hooks/exhaustive-deps

  async function findNow(id: string) {
    setErr("");
    try {
      setAsking({ ...asking, [id]: Date.now() });
      await sendCommand(id, "resync", { locate: "now" });
    } catch (e) { setErr(errorText(e as Error)); }
  }
  async function toggleLive(id: string) {
    setErr("");
    const on = (liveUntil[id] ?? 0) > Date.now();
    try {
      await sendCommand(id, "resync", on ? { locate: "stop" } : { locate: "live", minutes: 10 });
      setLiveUntil({ ...liveUntil, [id]: on ? 0 : Date.now() + 10 * 60_000 });
    } catch (e) { setErr(errorText(e as Error)); }
  }
  function focus(l: Loc) { map.current?.setView([l.lat, l.lng], 16); }

  function finishPolygon() {
    if (poly.length < 3) return setErr("En az 3 köşe gerekli.");
    const c = poly.reduce((a, v) => ({ lat: a.lat + v[0] / poly.length, lng: a.lng + v[1] / poly.length }), { lat: 0, lng: 0 });
    setAdding(c);
    setDrawMode(null);
  }
  function cancelDraw() { setAdding(null); setDrawMode(null); setPoly([]); }
  async function savePlace() {
    if (!adding || !draft.name.trim()) return;
    const isPoly = poly.length >= 3;
    const { data, error } = await supabase.from("places").insert({
      family_id: fam.familyId, name: draft.name.trim(), icon: draft.icon || null, lat: adding.lat, lng: adding.lng, radius_m: draft.radius,
      kind: isPoly ? "polygon" : "circle", polygon: isPoly ? poly : null,
    }).select().single();
    if (error) return setErr(errorText(error));
    setPlaces([...places, data as Place]);
    cancelDraw();
    setDraft({ name: "", icon: "🏫", radius: 150 });
  }
  async function removePlace(p: Place) {
    if (!confirm(`${p.name} silinsin mi?`)) return;
    await supabase.from("places").delete().eq("id", p.id);
    setPlaces(places.filter((x) => x.id !== p.id));
  }

  return (
    <div className="page">
      <header className="page-head">
        <Link to="/" className="icon-btn" aria-label="Geri"><Icon name="back" /></Link>
        <h1>📍 Konumlar</h1>
        <span />
      </header>
      {err && <p className="error">{err}</p>}
      <div className="chips">
        <button className={`chip-btn ${sel === "all" ? "on" : ""}`} onClick={() => setParams({})}>Tümü</button>
        {fam.children.map((c) => (
          <button key={c.id} className={`chip-btn ${sel === c.id ? "on" : ""}`} onClick={() => { setParams({ child: c.id }); setDay(today); }}>
            <span className="dot" style={{ background: c.color, marginTop: 0 }} /> {c.name}
          </button>
        ))}
      </div>
      <div className={`loc-map ${pickMode ? "picking" : ""}`} ref={box}>{mapErr && <p className="error">{mapErr}</p>}</div>
      {drawMode === "polygon" && <p className="small warn-text" style={{ margin: 0 }}>Köşelere sırayla dokun, sonra aşağıdan “Bitti”.</p>}

      {kids.map((c) => {
        const l = last[c.id];
        const p = l ? placeAt(l, places) : null;
        const isLive = (liveUntil[c.id] ?? 0) > Date.now();
        return (
          <div key={c.id} className="card loc-row">
            <div className="row gap-s" style={{ alignItems: "center" }}>
              <span className="dot" style={{ background: c.color, marginTop: 0 }} />
              <b className="grow">{c.name}</b>
              {l && <button className="link-btn tiny" onClick={() => focus(l)}>Haritada göster</button>}
            </div>
            <div className="muted small">
              {l ? <>{p ? `${p.icon ?? "📍"} ${p.name} · ` : ""}{ago(l.at)}{l.accuracy ? ` · ±${Math.round(l.accuracy)} m` : ""}{l.battery != null ? ` · 🔋 ${l.battery}%` : ""}</> : "Henüz konum yok (telefon güncellenince gelir)"}
              {asking[c.id] && " · ⏳ konum isteniyor…"}
              {isLive && " · 🔴 canlı"}
            </div>
            <div className="row gap-s wrap">
              <button className="btn small" disabled={!!asking[c.id]} onClick={() => findNow(c.id)}>📍 Şimdi bul</button>
              <button className={`btn small ${isLive ? "danger" : "ghost"}`} onClick={() => toggleLive(c.id)}>{isLive ? "⏹ Canlıyı durdur" : "🔴 Canlı izle (10 dk)"}</button>
              {sel === "all" && <button className="btn small ghost" onClick={() => setParams({ child: c.id })}>〰 Geçmiş</button>}
            </div>
          </div>
        );
      })}

      {route && <History path={path} places={places} day={day} today={today} setDay={setDay} onPick={focus} />}

      <div className="card">
        <h2>🗺 Alanlar <Info>Bildirim kurallarında kullanılacak bölgeler. Daire: haritada merkezine dokunup çevresini seçersin. Serbest alan: haritada köşelere sırayla dokunup “Bitti” dersin (okul bahçesi, mahalle gibi).</Info></h2>
        {places.map((p) => (
          <div key={p.id} className="place-row">
            <span style={{ fontSize: 20 }}>{p.icon ?? "📍"}</span>
            <button className="grow link-like" onClick={() => map.current?.setView([p.lat, p.lng], 16)}>
              <b>{p.name}</b>
              <div className="muted tiny">{p.kind === "polygon" ? `çizilen alan · ${p.polygon?.length ?? 0} köşe` : `${p.radius_m} m çevresi`}</div>
            </button>
            <button className="icon-btn" aria-label="Sil" onClick={() => removePlace(p)}>✕</button>
          </div>
        ))}
        {drawMode === "polygon" ? (
          <div className="row gap-s wrap" style={{ alignItems: "center" }}>
            <span className="small warn-text">Köşelere dokun ({poly.length})</span>
            <button className="btn small" disabled={poly.length < 3} onClick={finishPolygon}>Bitti</button>
            <button className="link-btn" disabled={!poly.length} onClick={() => setPoly(poly.slice(0, -1))}>Geri al</button>
            <button className="link-btn" onClick={cancelDraw}>Vazgeç</button>
          </div>
        ) : drawMode === "circle" ? (
          <div className="row gap-s"><span className="small warn-text">Haritada alanın ortasına dokun.</span><button className="link-btn" onClick={cancelDraw}>Vazgeç</button></div>
        ) : !adding ? (
          <div className="row gap-s wrap">
            <button className="btn small" onClick={() => { setDrawMode("circle"); box.current?.scrollIntoView({ behavior: "smooth" }); }}>＋ Daire alan</button>
            <button className="btn small ghost" onClick={() => { setPoly([]); setDrawMode("polygon"); box.current?.scrollIntoView({ behavior: "smooth" }); }}>✏️ Alan çiz</button>
          </div>
        ) : (
          <div className="stack-s">
            <div className="row gap-s">
              <input className="mini" style={{ width: 52, textAlign: "center" }} value={draft.icon} maxLength={4} onChange={(e) => setDraft({ ...draft, icon: e.target.value })} aria-label="Simge" />
              <input className="grow" placeholder="Ad (ör. Okul)" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoFocus />
            </div>
            {poly.length < 3 && (
              <label className="row gap-s small" style={{ alignItems: "center" }}>
                Çevresi
                <select value={draft.radius} onChange={(e) => setDraft({ ...draft, radius: Number(e.target.value) })}>
                  {[75, 100, 150, 200, 300, 500, 1000].map((r) => <option key={r} value={r}>{r} m</option>)}
                </select>
              </label>
            )}
            <div className="row gap-s">
              <button className="btn small" disabled={!draft.name.trim()} onClick={savePlace}>Kaydet</button>
              <button className="link-btn" onClick={cancelDraw}>Vazgeç</button>
            </div>
          </div>
        )}
      </div>

      <LocRules places={places} />
    </div>
  );
}

/** Tek çocuk: gün seç (son 30 gün), o günün durakları ve saatleri */
function History({ path, places, day, today, setDay, onPick }: {
  path: Loc[]; places: Place[]; day: string; today: string; setDay: (d: string) => void; onPick: (l: Loc) => void;
}) {
  const d = (n: number) => new Date(Date.now() - n * 86400_000).toLocaleDateString("sv-SE");
  const min = d(30);
  const hm = (s: string) => new Date(s).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  // Ardışık aynı yer / yakın noktalar tek satır: "Okul 07:48–13:10"
  const stops: { from: Loc; to: Loc; label: string }[] = [];
  for (const l of path) {
    const p = placeAt(l, places);
    const label = p ? `${p.icon ?? "📍"} ${p.name}` : "📍 Yolda / başka yer";
    const lastStop = stops[stops.length - 1];
    if (lastStop && lastStop.label === label) lastStop.to = l;
    else stops.push({ from: l, to: l, label });
  }
  return (
    <div className="card">
      <h2>〰 Geçmiş</h2>
      <div className="row gap-s wrap" style={{ alignItems: "center" }}>
        <button className={`chip-btn ${day === today ? "on" : ""}`} onClick={() => setDay(today)}>Bugün</button>
        <button className={`chip-btn ${day === d(1) ? "on" : ""}`} onClick={() => setDay(d(1))}>Dün</button>
        <input type="date" value={day} min={min} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} />
      </div>
      {!path.length && <p className="muted small">Bu gün için konum yok.</p>}
      {stops.slice().reverse().map((s, i) => (
        <button key={i} className="history-row" onClick={() => onPick(s.to)}>
          <span className="muted small">{hm(s.from.at)}{s.to.at !== s.from.at ? `–${hm(s.to.at)}` : ""}</span>
          <span className="grow">{s.label}</span>
        </button>
      ))}
      <p className="muted tiny" style={{ margin: 0 }}>Haritadaki çizgi o günün yolu; noktaların üstüne gelince saati görünür. Konumlar 30 gün saklanır.</p>
    </div>
  );
}

const DAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const TRIG: Record<LocRule["trigger"], string> = { arrive: "varınca", leave: "ayrılınca", near: "yaklaşınca" };

/** Konum bildirim kuralları: çocuklar, alanlar, ne zaman, gün-saat, mesaj */
function LocRules({ places }: { places: Place[] }) {
  const fam = useFamily();
  const [rules, setRules] = useState<LocRule[]>([]);
  const [edit, setEdit] = useState<LocRule | null>(null);
  const [err, setErr] = useState("");
  const load = async () => {
    const { data } = await supabase.from("location_rules").select("*").order("created_at");
    setRules((data ?? []) as LocRule[]);
  };
  useEffect(() => { void load(); }, []);
  const kidNames = (r: LocRule) => (r.child_ids == null ? "Bütün çocuklar" : r.child_ids.map((id) => fam.children.find((c) => c.id === id)?.name).filter(Boolean).join(", ") || "—");
  const placeNames = (r: LocRule) => r.place_ids.map((id) => { const p = places.find((x) => x.id === id); return p ? `${p.icon ?? "📍"} ${p.name}` : null; }).filter(Boolean).join(", ") || "alan yok";
  const when = (r: LocRule) => `${r.trigger === "near" ? `${r.near_m} m ` : ""}${TRIG[r.trigger]}${r.days?.length && r.days.length < 7 ? ` · ${r.days.map((d) => DAYS[d - 1]).join(" ")}` : ""}${r.start_time && r.end_time ? ` · ${r.start_time.slice(0, 5)}–${r.end_time.slice(0, 5)}` : ""}`;

  async function save(r: LocRule) {
    setErr("");
    if (!r.place_ids.length) return setErr("En az bir alan seç.");
    const row = { name: r.name.trim() || "Kural", enabled: r.enabled, child_ids: r.child_ids, place_ids: r.place_ids, trigger: r.trigger, near_m: r.near_m,
      days: r.days?.length && r.days.length < 7 ? r.days : null, start_time: r.start_time || null, end_time: r.end_time || null, message: r.message?.trim() || null };
    const q = r.id ? supabase.from("location_rules").update(row).eq("id", r.id) : supabase.from("location_rules").insert({ ...row, family_id: fam.familyId });
    const { error } = await q;
    if (error) return setErr(errorText(error));
    setEdit(null);
    void load();
  }
  async function patch(r: LocRule, v: Partial<LocRule>) {
    setRules(rules.map((x) => (x.id === r.id ? { ...x, ...v } : x)));
    const { error } = await supabase.from("location_rules").update(v).eq("id", r.id);
    if (error) setErr(errorText(error));
  }
  async function remove(r: LocRule) {
    if (!confirm(`"${r.name}" silinsin mi?`)) return;
    await supabase.from("location_rules").delete().eq("id", r.id);
    void load();
  }
  const blank = (): LocRule => ({ id: "", family_id: "", name: "", enabled: true, child_ids: null, place_ids: places[0] ? [places[0].id] : [], trigger: "arrive", near_m: 500, days: null, start_time: null, end_time: null, message: null });

  return (
    <div className="card">
      <h2>🔔 Bildirim kuralları <Info>Hangi çocuk hangi alana varınca, alandan ayrılınca ya da alana yaklaşınca bildirim gelsin. Bir kural birden çok çocuğa ve alana uygulanabilir; “Bütün çocuklar” sonradan eklenen çocuklara da geçerli. Hepsini Ayarlar → Bildirimler'deki “Yer bildirimi” ile topluca açıp kapatabilirsin. Konum 5 dk'da bir alındığından bildirim birkaç dakika gecikebilir.</Info></h2>
      {err && <p className="error small">{err}</p>}
      {!rules.length && !edit && <p className="muted small">Henüz kural yok. Önce yukarıdan alan ekle, sonra kural oluştur.</p>}
      {rules.map((r) => (
        <div key={r.id} className={`loc-rule ${r.enabled ? "" : "off"}`}>
          <div className="grow">
            <b>{r.name}</b>
            <div className="muted small">{kidNames(r)} · {placeNames(r)} · {when(r)}</div>
          </div>
          <label className="switch small"><input type="checkbox" checked={r.enabled} onChange={(e) => patch(r, { enabled: e.target.checked })} /> {r.enabled ? "açık" : "kapalı"}</label>
          <button className="link-btn tiny" onClick={() => setEdit({ ...r })}>Düzenle</button>
          <button className="link-btn tiny" onClick={() => setEdit({ ...r, id: "", name: `${r.name} (kopya)` })}>Kopyala</button>
          <button className="icon-btn" aria-label="Sil" onClick={() => remove(r)}>✕</button>
        </div>
      ))}
      {!edit ? (
        <button className="btn small" disabled={!places.length} onClick={() => setEdit(blank())}>＋ Yeni kural</button>
      ) : (
        <div className="stack-s loc-rule-edit">
          <input placeholder="Kural adı (ör. Okuldan çıkış)" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          <span className="muted small">Çocuklar</span>
          <div className="chips">
            <button className={`chip-btn ${edit.child_ids == null ? "on" : ""}`} onClick={() => setEdit({ ...edit, child_ids: edit.child_ids == null ? [] : null })}>Bütün çocuklar</button>
            {fam.children.map((c) => {
              const on = edit.child_ids == null || edit.child_ids.includes(c.id);
              return (
                <button key={c.id} className={`chip-btn ${on && edit.child_ids != null ? "on" : ""}`} disabled={edit.child_ids == null}
                  onClick={() => { const cur = edit.child_ids ?? []; setEdit({ ...edit, child_ids: cur.includes(c.id) ? cur.filter((x) => x !== c.id) : [...cur, c.id] }); }}>
                  <span className="dot" style={{ background: c.color, marginTop: 0 }} /> {c.name}
                </button>
              );
            })}
          </div>
          <span className="muted small">Alanlar</span>
          <div className="chips">
            {places.map((p) => (
              <button key={p.id} className={`chip-btn ${edit.place_ids.includes(p.id) ? "on" : ""}`}
                onClick={() => setEdit({ ...edit, place_ids: edit.place_ids.includes(p.id) ? edit.place_ids.filter((x) => x !== p.id) : [...edit.place_ids, p.id] })}>
                {p.icon ?? "📍"} {p.name}
              </button>
            ))}
          </div>
          <div className="row gap-s wrap" style={{ alignItems: "center" }}>
            <span className="muted small">Ne zaman</span>
            <select value={edit.trigger} onChange={(e) => setEdit({ ...edit, trigger: e.target.value as LocRule["trigger"] })}>
              <option value="arrive">Alana varınca</option>
              <option value="leave">Alandan ayrılınca</option>
              <option value="near">Alana yaklaşınca</option>
            </select>
            {edit.trigger === "near" && (
              <select value={edit.near_m} onChange={(e) => setEdit({ ...edit, near_m: Number(e.target.value) })}>
                {[300, 500, 1000, 2000].map((m) => <option key={m} value={m}>{m >= 1000 ? `${m / 1000} km` : `${m} m`}</option>)}
              </select>
            )}
          </div>
          <span className="muted small">Günler (hiçbiri seçili değilse her gün)</span>
          <div className="chips">
            {DAYS.map((d, i) => {
              const on = edit.days?.includes(i + 1) ?? false;
              return <button key={d} className={`chip-btn ${on ? "on" : ""}`} onClick={() => { const cur = edit.days ?? []; setEdit({ ...edit, days: on ? cur.filter((x) => x !== i + 1) : [...cur, i + 1].sort() }); }}>{d}</button>;
            })}
          </div>
          <div className="row gap-s wrap" style={{ alignItems: "center" }}>
            <span className="muted small">Saat (isteğe bağlı)</span>
            <input type="time" value={edit.start_time?.slice(0, 5) ?? ""} onChange={(e) => setEdit({ ...edit, start_time: e.target.value || null })} />
            <span>–</span>
            <input type="time" value={edit.end_time?.slice(0, 5) ?? ""} onChange={(e) => setEdit({ ...edit, end_time: e.target.value || null })} />
          </div>
          <input placeholder="Mesaj (boş bırakırsan: “Ayşe Okul alanından ayrıldı”)" value={edit.message ?? ""} onChange={(e) => setEdit({ ...edit, message: e.target.value })} />
          <div className="row gap-s">
            <button className="btn small" onClick={() => save(edit)}>Kaydet</button>
            <button className="link-btn" onClick={() => setEdit(null)}>Vazgeç</button>
          </div>
        </div>
      )}
    </div>
  );
}
