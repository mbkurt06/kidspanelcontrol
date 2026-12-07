import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export type Loc = { id: number; child_id: string; at: string; lat: number; lng: number; accuracy: number | null; battery: number | null; source: string };
export type Place = { id: string; family_id: string; name: string; icon: string | null; lat: number; lng: number; radius_m: number; kind: "circle" | "polygon"; polygon: [number, number][] | null };
/** Konum bildirim kuralı: çocuklar (null = hepsi), alanlar, varınca / ayrılınca / yaklaşınca, gün-saat */
export type LocRule = {
  id: string; family_id: string; name: string; enabled: boolean; child_ids: string[] | null; place_ids: string[];
  trigger: "arrive" | "leave" | "near"; near_m: number; days: number[] | null; start_time: string | null; end_time: string | null; message: string | null;
};

export function inPoly(lat: number, lng: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i];
    const [yj, xj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** İki nokta arası metre */
export function meters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(h));
}

export function placeAt(l: Loc, places: Place[]): Place | null {
  let best: Place | null = null;
  let bd = Infinity;
  for (const p of places) {
    if (p.kind === "polygon" && p.polygon && p.polygon.length > 2) {
      if (inPoly(l.lat, l.lng, p.polygon) && bd > 0) { best = p; bd = 0; }
      continue;
    }
    const d = meters(l, p);
    if (d <= p.radius_m && d < bd) { best = p; bd = d; }
  }
  return best;
}

export function ago(at: string): string {
  const m = Math.round((Date.now() - new Date(at).getTime()) / 60000);
  if (m < 1) return "şimdi";
  if (m < 60) return `${m} dk önce`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} sa önce`;
  return new Date(at).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Her çocuğun son konumu + yerler (ana sayfa kartı ve harita) */
export function useLastLocations(childIds: string[], pollMs = 60_000) {
  const [last, setLast] = useState<Record<string, Loc>>({});
  const [places, setPlaces] = useState<Place[]>([]);
  const ids = childIds.join(",");
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const [ls, ps] = await Promise.all([
        Promise.all(childIds.map((id) => supabase.from("child_locations").select("*").eq("child_id", id).order("at", { ascending: false }).limit(1).maybeSingle())),
        supabase.from("places").select("*").order("name"),
      ]);
      if (!alive) return;
      const m: Record<string, Loc> = {};
      for (const r of ls) if (r.data) m[(r.data as Loc).child_id] = r.data as Loc;
      setLast(m);
      setPlaces((ps.data ?? []) as Place[]);
    };
    void load();
    const t = setInterval(load, pollMs);
    return () => { alive = false; clearInterval(t); };
  }, [ids, pollMs]); // eslint-disable-line react-hooks/exhaustive-deps
  return { last, places, setPlaces };
}

// ── Leaflet (harita): sayfa açılınca CDN'den yüklenir ──
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let leaflet: Promise<any> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function loadLeaflet(): Promise<any> {
  if (leaflet) return leaflet;
  leaflet = new Promise((ok, fail) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    document.head.appendChild(css);
    const js = document.createElement("script");
    js.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    js.onload = () => ok((window as any).L);
    js.onerror = () => { leaflet = null; fail(new Error("Harita yüklenemedi")); };
    document.head.appendChild(js);
  });
  return leaflet;
}
