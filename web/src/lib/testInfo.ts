import { useSyncExternalStore } from "react";
import { supabase } from "./supabase";
import { ALL_SUBJECTS } from "./subjects";

/** Görevin testi: hangi ders, kaç soru (görev satırında gösterilir) */
type Info = { subject: string; questions: number | null; all: boolean; name: string };
let cache: Record<string, Info> = {};
let loaded = false;
const subs = new Set<() => void>();

async function load() {
  loaded = true;
  const { data } = await supabase.from("study_tests").select("id,name,subject,kind,sections,methods,mix").range(0, 999);
  const tests = (data ?? []) as { id: string; name: string; subject: string | null; kind: string; sections: { count?: number; all?: boolean }[] | null; methods: Record<string, number> | null; mix: { fixed?: unknown[] } | null }[];
  // "tüm sorular" seçilen testlerde soru sayısı: son denemedeki sayı
  const allIds = tests.filter((t) => (t.sections ?? []).some((s) => s.all)).map((t) => t.id);
  const last: Record<string, number> = {};
  if (allIds.length) {
    const r = await supabase.from("test_runs").select("test_id,questions,started_at").in("test_id", allIds).order("started_at", { ascending: false }).range(0, 499);
    for (const x of (r.data ?? []) as { test_id: string; questions: number }[]) if (last[x.test_id] == null && x.questions > 0) last[x.test_id] = x.questions;
  }
  const next: Record<string, Info> = {};
  for (const t of tests) {
    const secs = t.sections ?? [];
    const all = secs.some((s) => s.all);
    const n = secs.length ? secs.reduce((a, s) => a + (Number(s.count) || 0), 0) : Object.values(t.methods ?? {}).reduce((a, v) => a + (Number(v) || 0), 0);
    const fixed = Array.isArray(t.mix?.fixed) ? t.mix!.fixed!.length : 0;
    next[t.id] = { subject: t.subject ?? "fr", name: t.name, all: all && !fixed, questions: fixed || (all ? last[t.id] ?? null : n || null) };
  }
  cache = next;
  subs.forEach((f) => f());
}

export function useTestInfo() {
  return useSyncExternalStore((f) => { subs.add(f); if (!loaded) load(); return () => subs.delete(f); }, () => cache);
}

/** "📝 ➗ Matematik · 75 soru" */
export function testLine(testId: string | null | undefined): string | null {
  if (!testId) return null;
  const i = cache[testId];
  if (!i) return "📝 Test";
  const subj = ALL_SUBJECTS.find((s) => s.code === i.subject)?.label ?? i.subject;
  const q = i.questions ? `${i.questions} soru` : i.all ? "tüm sorular" : null;
  return ["📝 " + subj, q].filter(Boolean).join(" · ");
}
