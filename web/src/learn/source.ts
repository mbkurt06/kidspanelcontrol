import { createClient } from "@supabase/supabase-js";
import { KEY, URL, supabase } from "../lib/supabase";
import { deckOrder, loadCards, loadDecks, loadItems, type Card, type Deck, type Item } from "./data";

/** Dersler modülünün veri kaynağı: panel (ebeveyn) ya da çocuğun telefonu (Orbit uygulaması içinden) */
export type Run = { id: string; task_id: string; round: number | null; day: string; status: string; tasks: { title: string; path_subject: string | null; path_lessons: number | null; vocab_cards: number | null; test_id: string | null; reward_minutes: number | null; daily_rounds: number | null } | null };
export type SaveBody = { started: string; seconds: number; method: string; deckIds: string[]; answers: { card?: string; item?: string; correct: boolean; method: string }[]; source: "path" | "learn"; subject: string };
export type TestStart = { test_run_id: string; title: string; name: string; subject: string; kind: string; items: unknown[]; answer_mode: string;
  progress: unknown[]; time_limit_min: number; started_at: string; exits: number; max_exits: number; max_minutes?: number; retest?: boolean; reward_mode?: string; pass_pct?: number; questions?: number };
export type TestApi = {
  start: (run: string) => Promise<TestStart>;
  vocab: (ids: string[]) => Promise<{ cards: { id: string; fr: string; de: string; example?: string | null }[]; sentences: { id: string; fr: string; de: string }[] }>;
  progress: (testRun: string, answers: unknown[]) => void;
  finish: (testRun: string, seconds: number, answers: unknown[]) => Promise<Record<string, unknown> | null>;
  exit: (testRun: string) => Promise<{ ok: boolean }>;
};
export type LockTopic = { id: string; name: string; unit_no: number | null; book: string | null; done: boolean; wrong: string[] };
export type Lock = { id: string; subject: string; status: "study" | "retest" | "cleared"; created_at: string; cleared_at?: string | null; topics: LockTopic[] };
export type LockApi = { get: () => Promise<Lock[]>; done: (deck: string) => Promise<Lock[]> };
export type Src = {
  test: TestApi | null;
  lock: LockApi | null;
  device: boolean;
  childId: string | null;
  childName: string;
  ready: boolean;
  decks: () => Promise<Deck[]>;
  items: (ids: string[]) => Promise<Item[]>;
  cards: (ids: string[]) => Promise<Card[]>;
  stars: (ids: string[]) => Promise<Record<string, number>>;
  runs: () => Promise<Run[]>;
  save: (b: SaveBody) => Promise<boolean>;
  exit: () => void;
  openTest: ((runId: string) => void) | null;
};

type StarRow = { deck_ids: string[] | null; method: string; cards: number; known: number };
export function starsFrom(rows: StarRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of rows) {
    if (!s.deck_ids || s.deck_ids.length !== 1 || !(s.cards > 0) || s.known * 10 < s.cards * 8) continue;
    const n = Number(s.method.slice(4)); const id = s.deck_ids[0];
    if (n > (out[id] ?? 0)) out[id] = n;
  }
  return out;
}

/* ---------- panel ---------- */
export function parentSrc(familyId: string | null, childId: string | null, childName: string, exit: () => void): Src {
  return {
    device: false, childId, childName, ready: !!familyId,
    // Görev testleri Test profili adına (sunucu kuralları aynı)
    lock: childId ? {
      get: async () => { const { data } = await supabase.rpc("panel_test", { p_action: "lock_get", p_args: {} }); return (data as Lock[]) ?? []; },
      done: async (id) => { const { data } = await supabase.rpc("panel_test", { p_action: "lock_done", p_args: { id } }); return (data as Lock[]) ?? []; },
    } : null,
    test: childId ? {
      start: async (run) => {
        const { data, error } = run.startsWith("lock:")
          ? await supabase.rpc("panel_test", { p_action: "lock_retest", p_args: { id: run.slice(5) } })
          : await supabase.rpc("panel_test", { p_action: "start", p_args: { run } });
        if (error) throw error; return data as TestStart;
      },
      vocab: async (ids) => { const { data } = await supabase.rpc("panel_test", { p_action: "vocab", p_args: { ids } }); return (data as { cards: []; sentences: [] }) ?? { cards: [], sentences: [] }; },
      progress: (tr, answers) => { supabase.rpc("panel_test", { p_action: "progress", p_args: { tr, answers } }).then(() => undefined, () => undefined); },
      finish: async (tr, seconds, answers) => { const { data, error } = await supabase.rpc("panel_test", { p_action: "finish", p_args: { tr, seconds, answers } }); return error ? null : (data as Record<string, unknown>); },
      exit: async (tr) => { const { data, error } = await supabase.rpc("panel_test", { p_action: "exit", p_args: { tr } }); return error ? { ok: true } : (data as { ok: boolean }); },
    } : null,
    decks: () => (familyId ? loadDecks(familyId) : Promise.resolve([])),
    items: loadItems,
    cards: loadCards,
    stars: async () => {
      if (!childId) return {};
      const { data } = await supabase.from("vocab_sessions").select("deck_ids,method,cards,known")
        .eq("child_id", childId).eq("source", "path").in("method", ["path1", "path2", "path3"]).range(0, 9999);
      return starsFrom((data ?? []) as StarRow[]);
    },
    runs: async () => {
      if (!childId) return [];
      const from = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
      const { data } = await supabase.from("task_runs").select("id,task_id,round,day,status,tasks(title,path_subject,path_lessons,vocab_cards,test_id,reward_minutes,daily_rounds)")
        .eq("child_id", childId).gte("day", from).order("day", { ascending: false }).order("round", { ascending: false }).limit(300);
      return (data ?? []) as unknown as Run[];
    },
    save: async (b) => {
      if (!childId) return false;
      const { error } = await supabase.rpc("panel_learn_session", { p_child: childId, p_started: b.started, p_seconds: b.seconds, p_method: b.method,
        p_deck_ids: b.deckIds, p_answers: b.answers, p_source: b.source, p_subject: b.subject });
      return !error;
    },
    exit,
    openTest: null,
  };
}

/* ---------- çocuğun telefonu ---------- */
type Bridge = { token: () => string; close: () => void; openTest?: (runId: string) => void; look?: () => string; openSettings?: () => void; openTasks?: () => void; nav?: (visible: boolean) => void; embedded?: () => boolean };
/** Orbit uygulamasının içinde bir sayfa (alt menü Orbit'in) */
export const embedded = (): boolean => { try { return !!bridge()?.embedded?.(); } catch { return false; } };
export const bridge = (): Bridge | null => ((window as unknown as { OrbitDevice?: Bridge }).OrbitDevice ?? null);

let devClient: typeof supabase | null = null;
function dev() {
  if (!devClient) devClient = createClient(URL, KEY, {
    db: { schema: "orbit" },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "orbit.learn.device" },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        const t = bridge()?.token();
        if (t) h.set("Authorization", "Bearer " + t);
        return fetch(input, { ...init, headers: h });
      },
    },
  }) as unknown as typeof supabase;
  return devClient;
}
async function call<T>(what: string, decks?: string[]): Promise<T> {
  const { data, error } = await dev().rpc("device_learn", { p_what: what, p_decks: decks ?? null });
  if (error) throw error;
  return data as T;
}

export async function deviceProfile(): Promise<{ child_id: string; name: string } | null> {
  try { return await call("profile"); } catch { return null; }
}

export function deviceSrc(childId: string | null, childName: string): Src {
  const b = bridge();
  return {
    device: true, childId, childName, ready: true,
    lock: {
      get: async () => { const { data } = await dev().rpc("device_lock", { p_action: "get", p_id: null }); return (data as Lock[]) ?? []; },
      done: async (id) => { const { data } = await dev().rpc("device_lock", { p_action: "done", p_id: id }); return (data as Lock[]) ?? []; },
    },
    test: {
      start: async (run) => {
        const { data, error } = run.startsWith("lock:")
          ? await dev().rpc("device_lock", { p_action: "retest", p_id: run.slice(5) })
          : await dev().rpc("device_test_start", { p_run: run });
        if (error) throw error; return data as TestStart;
      },
      vocab: async (ids) => (await call<{ cards: []; sentences: [] }>("vocab", ids).catch(() => ({ cards: [], sentences: [] }))),
      progress: (tr, answers) => { dev().rpc("device_test_progress", { p_test_run: tr, p_answers: answers }).then(() => undefined, () => undefined); },
      finish: async (tr, seconds, answers) => { const { data, error } = await dev().rpc("device_test_finish", { p_test_run: tr, p_seconds: seconds, p_answers: answers }); return error ? null : (data as Record<string, unknown>); },
      exit: async (tr) => { const { data, error } = await dev().rpc("device_test_exit", { p_test_run: tr }); return error ? { ok: true } : (data as { ok: boolean }); },
    },
    decks: async () => ((await call<Deck[]>("decks").catch(() => [])) ?? []).map((d) => ({ ...d, subject: d.subject ?? "fr" })).sort(deckOrder),
    items: async (ids) => (ids.length ? (await call<Item[]>("items", ids).catch(() => [])) ?? [] : []),
    cards: async (ids) => (ids.length ? (await call<Card[]>("cards", ids).catch(() => [])) ?? [] : []),
    stars: async () => starsFrom((await call<StarRow[]>("stars").catch(() => [])) ?? []),
    runs: async () => (await call<Run[]>("runs").catch(() => [])) ?? [],
    save: async (s) => {
      const { error } = await dev().rpc("device_study_session", { p_started: s.started, p_seconds: s.seconds, p_method: s.method, p_direction: null,
        p_deck_ids: s.deckIds, p_answers: s.answers, p_source: s.source, p_subject: s.subject });
      return !error;
    },
    exit: () => b?.close(),
    openTest: b?.openTest ? (id: string) => b.openTest!(id) : null,
  };
}
