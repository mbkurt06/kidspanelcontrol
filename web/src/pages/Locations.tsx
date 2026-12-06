import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useFamily } from "../lib/family";
import { errorText, supabase } from "../lib/supabase";
import { sendCommand } from "../lib/actions";
import { ago, loadLeaflet, placeAt, useLastLocations, type Loc, type Place } from "../lib/locations";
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
  const [adding, setAdding] = useState<null | { lat: number; lng: number }>(null);
  const [pickMode, setPickMode] = useState(false);
  const [draft, setDraft] = useState({ name: "", icon: "🏠", radius: 150 });
  const [err, setErr] = useState("");
  const [mapErr, setMapErr] = useState("");
  const box = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const map = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const layer = useRef<any>(null);
  const fitted = useRef(false);
  const pickRef = useRef(pickMode);
  pickRef.current = pickMode;

  // Harita kur
  useEffect(() => {
    let off = false;
    loadLeaflet().then((L) => {
      if (off || !box.current || map.current) return;
      map.current = L.map(box.current, { zoomControl: true }).setView([51.1, 10.4], 6);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map.current);
      layer.current = L.layerGroup().addTo(map.current);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      map.current.on("click", (e: any) => { if (pickRef.current) { setAdding({ lat: e.latlng.lat, lng: e.latlng.lng }); setPickMode(false); } });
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
    for (const p of places) {
      L.circle([p.lat, p.lng], { radius: p.radius_m, color: "#8b7cf6", weight: 1, fillOpacity: 0.08 }).addTo(layer.current);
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
  }, [last, places, path, kids, route]);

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

  async function savePlace() {
    if (!adding || !draft.name.trim()) return;
    const { data, error } = await supabase.from("places").insert({
      family_id: fam.familyId, name: draft.name.trim(), icon: draft.icon || null, lat: adding.lat, lng: adding.lng, radius_m: draft.radius,
    }).select().single();
    if (error) return setErr(errorText(error));
    setPlaces([...places, data as Place]);
    setAdding(null);
    setDraft({ name: "", icon: "🏫", radius: 150 });
  }
  async function patchPlace(p: Place, v: Partial<Place>) {
    setPlaces(places.map((x) => (x.id === p.id ? { ...x, ...v } : x)));
    const { error } = await supabase.from("places").update(v).eq("id", p.id);
    if (error) setErr(errorText(error));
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
      {pickMode && <p className="small warn-text" style={{ margin: 0 }}>Haritada yerin ortasına dokun.</p>}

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
        <h2>📍 Yerler <Info>Çocuk bir yere varınca ya da ayrılınca bildirim gelir (ör. “Ayşe okula vardı”). Bildirimleri Ayarlar → Bildirimler'den “Yer bildirimi” ile topluca açıp kapatabilirsin; her yer için ayrıca aşağıdan.</Info></h2>
        {places.map((p) => (
          <div key={p.id} className="place-row">
            <span style={{ fontSize: 20 }}>{p.icon ?? "📍"}</span>
            <div className="grow">
              <b>{p.name}</b>
              <div className="muted tiny">{p.radius_m} m çevresi</div>
            </div>
            <label className="row gap-xs small"><input type="checkbox" checked={p.notify_arrive} onChange={(e) => patchPlace(p, { notify_arrive: e.target.checked })} /> varınca</label>
            <label className="row gap-xs small"><input type="checkbox" checked={p.notify_leave} onChange={(e) => patchPlace(p, { notify_leave: e.target.checked })} /> çıkınca</label>
            <button className="icon-btn" aria-label="Sil" onClick={() => removePlace(p)}>✕</button>
          </div>
        ))}
        {!adding ? (
          <button className="btn small" onClick={() => { setPickMode(true); box.current?.scrollIntoView({ behavior: "smooth" }); }}>＋ Yer ekle (haritada seç)</button>
        ) : (
          <div className="stack-s">
            <div className="row gap-s">
              <input className="mini" style={{ width: 52, textAlign: "center" }} value={draft.icon} maxLength={4} onChange={(e) => setDraft({ ...draft, icon: e.target.value })} aria-label="Simge" />
              <input className="grow" placeholder="Ad (ör. Okul)" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoFocus />
            </div>
            <label className="row gap-s small" style={{ alignItems: "center" }}>
              Çevresi
              <select value={draft.radius} onChange={(e) => setDraft({ ...draft, radius: Number(e.target.value) })}>
                {[75, 100, 150, 200, 300, 500].map((r) => <option key={r} value={r}>{r} m</option>)}
              </select>
            </label>
            <div className="row gap-s">
              <button className="btn small" disabled={!draft.name.trim()} onClick={savePlace}>Kaydet</button>
              <button className="link-btn" onClick={() => setAdding(null)}>Vazgeç</button>
            </div>
          </div>
        )}
      </div>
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
