import { supabase } from "../lib/supabase";

export type D = Record<string, unknown>;
export type Item = { id: string; deck_id: string; type: string; data: D; sort: number | null };
export type Deck = { id: string; name: string; subject: string; unit_no: number | null; section_no: number | null; sort: number | null; book: string | null };
export type Card = { id: string; deck_id: string; fr: string; de: string; example: string | null };

export type SubjectDef = { code: string; name: string; color: string; icon: string; book?: string };
export const SUBJECTS: SubjectDef[] = [
  { code: "fr", name: "Fransızca", color: "#F2706B", icon: "M4 5h9M8.5 3v2M6 5c0 4 3 7 6 8M11 5c-1 4-4 7-7 8M13 21l4-9 4 9M14.5 18h5" },
  { code: "math", name: "Matematik", color: "#6E9BFF", icon: "M5 12h14M12 5v14M5 5l3 3M8 5L5 8M16 17h3M16 19h3" },
  { code: "bio", name: "Biyoloji", color: "#5FCB7A", icon: "M5 19c0-8 6-14 14-14 0 8-6 14-14 14zM5 19l7-7" },
  { code: "en", name: "İngilizce", color: "#46C2B4", icon: "M4 6h10a4 4 0 0 1 0 8H8l-4 4V6zM14 10h6v8l-3-2h-3" },
  { code: "de", name: "Almanca", color: "#FFC857", icon: "M4 19V6a2 2 0 0 1 2-2h12v15H6a2 2 0 0 0-2 2M8 8h6M8 11h6" },
];
export const subjectOf = (code: string) => SUBJECTS.find((s) => s.code === code) ?? { code, name: code, color: "#A98BFF", icon: "M4 5h16v14H4z" };

/** Kart, kitaptaki ünite sırasına göre */
export const deckOrder = (a: Deck, b: Deck) =>
  (a.unit_no ?? 999) - (b.unit_no ?? 999) || (a.section_no ?? 999) - (b.section_no ?? 999) || (a.sort ?? 999) - (b.sort ?? 999) || a.name.localeCompare(b.name);

export async function loadDecks(familyId: string): Promise<Deck[]> {
  const { data } = await supabase.from("vocab_decks").select("id,name,subject,unit_no,section_no,sort,book")
    .eq("family_id", familyId).is("deleted_at", null).range(0, 4999);
  return ((data ?? []) as Deck[]).map((d) => ({ ...d, subject: d.subject ?? "fr" })).sort(deckOrder);
}

export async function loadItems(deckIds: string[]): Promise<Item[]> {
  if (!deckIds.length) return [];
  const out: Item[] = [];
  for (let i = 0; i < deckIds.length; i += 50) {
    const { data } = await supabase.from("study_items").select("id,deck_id,type,data,sort")
      .in("deck_id", deckIds.slice(i, i + 50)).is("deleted_at", null).order("sort").range(0, 9999);
    out.push(...((data ?? []) as Item[]));
  }
  return out;
}

export async function loadCards(deckIds: string[]): Promise<Card[]> {
  if (!deckIds.length) return [];
  const { data } = await supabase.from("vocab_cards").select("id,deck_id,fr,de,example")
    .in("deck_id", deckIds).is("deleted_at", null).order("sort").range(0, 9999);
  return (data ?? []) as Card[];
}

/** Öğrenme yolu yıldızları (telefondaki kuralla aynı: %80 ve üstü ders = yıldız) */
export async function loadStars(childId: string | null, deckIds: string[]): Promise<Record<string, number>> {
  if (!childId || !deckIds.length) return {};
  const { data } = await supabase.from("vocab_sessions").select("deck_ids,method,cards,known")
    .eq("child_id", childId).eq("source", "path").in("method", ["path1", "path2", "path3"]).range(0, 9999);
  const out: Record<string, number> = {};
  for (const s of (data ?? []) as { deck_ids: string[] | null; method: string; cards: number; known: number }[]) {
    if (!s.deck_ids || s.deck_ids.length !== 1 || !(s.cards > 0) || s.known * 10 < s.cards * 8) continue;
    const n = Number(s.method.slice(4)); const id = s.deck_ids[0];
    if (n > (out[id] ?? 0)) out[id] = n;
  }
  return out;
}

export const TEACH = new Set(["lern", "adim"]);
const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter((w) => w.length > 3);
const itemText = (it: Item) => JSON.stringify(it.data).toLowerCase();

/** Ders sırası: her bilgi kartından sonra ona uyan en fazla 3 soru, kalanlar sonda */
export function buildLesson(items: Item[]): Item[] {
  const lern = items.filter((i) => TEACH.has(i.type));
  const rest = items.filter((i) => !TEACH.has(i.type));
  if (!lern.length) return rest;
  const used = new Set<string>();
  const out: Item[] = [];
  for (const l of lern) {
    out.push(l);
    const d = l.data;
    const keys = [...((d.terms as string[] | undefined) ?? []).flatMap(words), ...words(String(d.title ?? ""))];
    const match = rest.filter((r) => !used.has(r.id) && keys.some((k) => itemText(r).includes(k))).slice(0, 3);
    match.forEach((m) => { used.add(m.id); out.push(m); });
  }
  return out.concat(rest.filter((r) => !used.has(r.id)));
}
