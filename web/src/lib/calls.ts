import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

export type CallList = { id: string; family_id: string; name: string; icon: string | null; sort_order: number };
export type CallMember = { id: string; family_id: string; list_id: string; name: string; number: string };
/** in / out: all | lists | off; listeler seçili arama listeleri; kiosk_* boş değilse tam kilitte onlar geçerli */
export type CallSettings = { in: "all" | "lists" | "off"; out: "all" | "lists" | "off"; in_lists: string[]; out_lists: string[]; kiosk_in_lists?: string[] | null; kiosk_out_lists?: string[] | null };

export const numKey = (n: string) => n.replace(/\D/g, "").slice(-9);

export function normSettings(s: Partial<CallSettings> & { in?: string; out?: string } | null | undefined): CallSettings {
  const m = (v?: string) => (v === "allowed" ? "lists" : v === "lists" || v === "off" ? v : "all") as CallSettings["in"];
  return { in: m(s?.in), out: m(s?.out), in_lists: s?.in_lists ?? [], out_lists: s?.out_lists ?? [], kiosk_in_lists: s?.kiosk_in_lists ?? null, kiosk_out_lists: s?.kiosk_out_lists ?? null };
}

/** Ailenin arama listeleri ve üyeleri */
export function useCallLists() {
  const [lists, setLists] = useState<CallList[]>([]);
  const [members, setMembers] = useState<CallMember[]>([]);
  const reload = useCallback(async () => {
    const [l, m] = await Promise.all([
      supabase.from("call_lists").select("*").order("sort_order").order("created_at"),
      supabase.from("call_list_members").select("*").order("name"),
    ]);
    setLists((l.data ?? []) as CallList[]);
    setMembers((m.data ?? []) as CallMember[]);
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { lists, members, reload };
}
