import { useTestInfo } from "../lib/testInfo";
import TestApprovalCard from "../components/TestApprovalCard";
import { useCallback, useEffect, useMemo, useState, type MouseEvent } from "react";
import { DateField } from "../components/DateTime";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ChildChips } from "../components/ChildChips";
import { useFamily } from "../lib/family";
import { errorText, supabase } from "../lib/supabase";
import { minutesText, relTime, todayISO } from "../lib/util";
import {
  PROOF_LABEL,
  STATUS_LABEL,
  VALIDITY_LABEL,
  type RewardValidity,
  type Task,
  type TaskProof,
  type TaskRun,
  type TaskGroup,
  type TaskGroupRun,
  type TaskTemplate,
} from "../lib/types";
import TaskGroupDetail from "../components/TaskGroupDetail";
import { specText } from "../lib/taskWork";
import { groupDay, groupProgress, newGroup, repeatText } from "../lib/groups";
import { Icon } from "../components/Icon";
import { Info } from "../components/Info";
import { MinuteStepper } from "../components/MinuteStepper";
import { RecordingList } from "../components/RecordingPlayer";
import { STARTER_TEMPLATES } from "../lib/templates";
import { mediaLinks } from "../lib/media";
import { ProofGrid } from "../components/ProofGrid";

// --- Görev zaman aralığı: başlangıç (oluşturulma ya da ileri tarih) → bitiş ---
const BERLIN = "Europe/Berlin";
const isoLocal = (iso: string) => {
  const d = new Date(iso);
  const date = d.toLocaleDateString("sv-SE", { timeZone: BERLIN });
  const time = d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: BERLIN });
  return { date, time };
};
const dShort = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}.${m}.${y}`; };
const hm = (t: string | null | undefined) => (t ? t.slice(0, 5) : null);
type Win = { sDate: string; sTime: string; eDate: string; eTime: string };
function startOf(createdAt: string, date: string, time: string | null | undefined): [string, string] {
  if (time) return [date, hm(time)!];
  const c = isoLocal(createdAt);
  return c.date >= date ? [c.date, c.time] : [date, "00:00"];
}
function taskWindow(t: Task, g: TaskGroup | null | undefined, day: string): Win {
  if (g) {
    if (g.recurrence === "once") {
      const [sDate, sTime] = startOf(g.created_at, g.start_date, g.start_time);
      return { sDate, sTime, eDate: g.end_date ?? g.start_date, eTime: hm(g.due_time) ?? "23:59" };
    }
    const [sDate, sTime] = startOf(g.created_at, day, g.start_time);
    return { sDate, sTime, eDate: day, eTime: hm(g.due_time) ?? "23:59" };
  }
  if (t.recurrence !== "once") {
    const [sDate, sTime] = startOf(t.created_at, day, null);
    return { sDate, sTime, eDate: day, eTime: hm(t.due_time) ?? "23:59" };
  }
  const [sDate, sTime] = startOf(t.created_at, t.start_date, null);
  return { sDate, sTime, eDate: t.due_date ?? t.end_date ?? t.start_date, eTime: hm(t.due_time) ?? "23:59" };
}
/** Liste için tüm süre: başlangıç (oluşturulma ya da ileri tarih) → son yapılması gereken gün ve saat */
function taskSpan(t: Task, g: TaskGroup | null | undefined): Win | (Omit<Win, "eDate" | "eTime"> & { eDate: null; eTime: null }) {
  if (g) {
    const [sDate, sTime] = startOf(g.created_at, g.start_date, g.start_time);
    const eDate = g.recurrence === "once" ? g.end_date ?? g.start_date : g.end_date;
    return eDate ? { sDate, sTime, eDate, eTime: hm(g.due_time) ?? "23:59" } : { sDate, sTime, eDate: null, eTime: null };
  }
  const [sDate, sTime] = startOf(t.created_at, t.start_date, null);
  const eDate = t.recurrence !== "once" ? t.end_date : t.due_date ?? t.end_date ?? t.start_date;
  return eDate ? { sDate, sTime, eDate, eTime: hm(t.due_time) ?? "23:59" } : { sDate, sTime, eDate: null, eTime: null };
}
const spanText = (w: ReturnType<typeof taskSpan>) => (w.eDate ? winText(w as Win) : `${dShort(w.sDate)} ${w.sTime} – süresiz`);
/** Bugün listesinde: tekrarlı görevlerde o günün tarihi, tek seferliklerde tüm süre */
const dayLine = (t: Task, g: TaskGroup | null | undefined, day: string) => {
  const rec = g ? g.recurrence !== "once" : t.recurrence !== "once";
  if (!rec) return spanText(taskSpan(t, g ?? null));
  const w = taskWindow(t, g, day);
  return `${dShort(day)} · ${w.eTime === "23:59" ? `${w.sTime}'dan itibaren` : `${w.sTime}–${w.eTime}`}`;
};
const winText = (w: Win) =>
  w.sDate === w.eDate ? `${dShort(w.sDate)} ${w.sTime}–${w.eTime}` : `${dShort(w.sDate)} ${w.sTime} – ${dShort(w.eDate)} ${w.eTime}`;
const winEnded = (w: Win) => new Date(`${w.eDate}T${w.eTime}:00`).getTime() < Date.now();
const FINAL = new Set(["approved", "expired", "claimed"]);
const Pencil = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
);
/** Kanıt özeti: fotoğraf, kamera kaydı, ekran görüntüsü, ekran kaydı */
const proofText = (t?: Task) =>
  !t
    ? ""
    : [
        t.proof === "none" ? null : "fotoğraf",
        t.record_minutes != null ? "kamera kaydı" : null,
        t.screenshot_min != null ? "ekran görüntüsü" : null,
        t.screen_record_minutes != null ? "ekran kaydı" : null,
      ].filter(Boolean).join(" · ");
const runTone = (st: string) => (st === "approved" ? "good" : st === "submitted" ? "accent" : st === "rejected" || st === "expired" ? "warn" : "quiet");
const rewardText = (n: number | null | undefined) => (n ? `${n > 0 ? "+" : ""}${n} dk` : "—");
/** Ödül + ceza: bitmiş görevde sonucu (onay → +, süresi doldu → −), açıkta ikisini birden gösterir */
const taskRewardText = (t: Task, status?: string | null) => {
  const plus = (t.reward_minutes ?? 0) > 0 ? t.reward_minutes! : 0;
  const minus = t.fail_minutes ?? 0;
  if (status === "expired") return minus ? `−${minus} dk` : "—";
  if (status === "approved" || !minus) return rewardText(t.reward_minutes);
  return plus ? `+${plus} / −${minus}` : `−${minus} dk`;
};
/** Satır sonu sütunları: tekrar · puan · durum · düzenle · aç/kapa — her satırda aynı hizada */
function Meta({ repeat, repeatTitle, repeatCount, reward, status, edit, arrow }: { repeat?: boolean; repeatTitle?: string; repeatCount?: string | null; reward?: string | null; status?: string | null; edit?: JSX.Element | null; arrow?: JSX.Element | null }) {
  return (
    <span className="row-meta">
      <span className="m-repeat">{repeat && <span className="repeat-badge" title={repeatTitle ?? "Tekrarlı"} aria-label="Tekrarlı">↻</span>}{repeat && repeatCount && <span className="repeat-count" title="Bugün yapılan tur / günlük en fazla">{repeatCount}</span>}</span>
      <span className="m-reward">{reward != null && <span className="reward-chip">{reward}</span>}</span>
      <span className="m-status">{status && <span className={`pill ${runTone(status)}`}>{STATUS_LABEL[status as keyof typeof STATUS_LABEL] ?? status}</span>}</span>
      <span className="m-edit">{edit}</span>
      <span className="m-arrow">{arrow}</span>
    </span>
  );
}
/** Grubun durumu, tek görevlerle aynı sözcüklerle */
function groupStatus(pr: { status: string }, rs: TaskRun[]): string {
  if (pr.status === "met") return "approved";
  if (pr.status === "failed") return "expired";
  if (rs.some((r) => r.status === "submitted")) return "submitted";
  if (rs.some((r) => r.status === "rejected")) return "rejected";
  if (rs.some((r) => r.status === "approved" || r.status === "started")) return "started";
  return "open";
}
const EditIcon = ({ onClick, label }: { onClick?: (e: MouseEvent) => void; label: string }) =>
  onClick ? (
    <button className="icon-pill" aria-label={label} title={label} onClick={onClick}><Pencil /></button>
  ) : (
    <span className="icon-pill" aria-hidden="true" title={label}><Pencil /></span>
  );
const Folder = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
);

export default function Tasks() {
  useTestInfo();
  const fam = useFamily();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [runs, setRuns] = useState<TaskRun[]>([]);
  const [groups, setGroups] = useState<TaskGroup[]>([]);
  const [groupRuns, setGroupRuns] = useState<TaskGroupRun[]>([]);
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  // Çocuk seçimi menüdeki seçimle aynı (ayrı tutulunca menüde başka çocuk seçiliyken görevler "bugün olmayan" görünüyordu)
  const childFilter = fam.selectedChildId;
  const [err, setErr] = useState("");
  const today = todayISO();
  const [historyView, setHistoryView] = useState<"day" | "week" | "month" | "range">("day");
  const [rangeFrom, setRangeFrom] = useState(todayISO("Europe/Berlin", -7));
  const [rangeTo, setRangeTo] = useState(today);
  const monthStart = `${today.slice(0, 7)}-01`;
  const selectedId = params.get("group");
  const tabParam = params.get("tab") as "tasks" | "settings" | "history" | null;

  const load = useCallback(async () => {
    await supabase.rpc("parent_ensure_runs", { p_day: today });
    const [t, r, tp, g, gr] = await Promise.all([
      supabase.from("tasks").select("*").order("created_at", { ascending: false }),
      supabase.from("task_runs").select("*").order("day", { ascending: false }).limit(400),
      supabase.from("task_templates").select("*").order("title"),
      supabase.from("task_groups").select("*").order("sort").order("created_at"),
      supabase.from("task_group_runs").select("*").gte("day", todayISO("Europe/Berlin", -40)),
    ]);
    if (t.error) setErr(errorText(t.error));
    setTasks((t.data ?? []) as Task[]);
    setRuns((r.data ?? []) as TaskRun[]);
    setTemplates((tp.data ?? []) as TaskTemplate[]);
    setGroups((g.data ?? []) as TaskGroup[]);
    setGroupRuns((gr.data ?? []) as TaskGroupRun[]);
  }, [today]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  const taskById = useMemo(() => Object.fromEntries(tasks.map((t) => [t.id, t])), [tasks]);
  const childName = (id: string) => fam.children.find((c) => c.id === id)?.name ?? "";
  const childColor = (id: string) => fam.children.find((c) => c.id === id)?.color ?? "#888";
  const visibleChildIds = new Set(fam.visibleChildren.map((c) => c.id));
  const forChild = (ids: string[]) => childFilter === "all" || ids.includes(childFilter);
  // Bugün listesinde çocuğun görevlerini gizle / göster (bu cihazda hatırlanır)
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem("orbit.tasksHidden") ?? "[]") as string[]); } catch { return new Set(); }
  });
  const toggleHidden = (id: string) => setHidden((x) => {
    const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id);
    try { localStorage.setItem("orbit.tasksHidden", JSON.stringify([...n])); } catch { /* yoksay */ }
    return n;
  });

  const pending = runs.filter((r) => r.status === "submitted" && visibleChildIds.has(r.child_id) && (childFilter === "all" || r.child_id === childFilter));
  const todays = runs.filter(
    (r) => visibleChildIds.has(r.child_id) && (childFilter === "all" || r.child_id === childFilter) && (() => {
      const t = taskById[r.task_id];
      const g = t?.group_id ? groups.find((x) => x.id === t.group_id) : null;
      if (g) return r.day === groupDay(g);
      return r.day === today || (t?.recurrence === "once" && ["open", "started", "rejected"].includes(r.status));
    })()
  );
  const rewards = runs.filter((r) => r.status === "approved" && r.reward_text && !r.reward_delivered_at && visibleChildIds.has(r.child_id));
  const history = runs.filter((r) => {
    if (!visibleChildIds.has(r.child_id) || (childFilter !== "all" && r.child_id !== childFilter)) return false;
    const from = historyView === "range" ? rangeFrom : historyView === "month" ? monthStart : historyView === "week" ? todayISO("Europe/Berlin", -6) : today;
    const to = historyView === "range" ? rangeTo : today;
    // Biten görev, bittiği güne göre de görünür (ör. birkaç gün süren grupta bugün onaylanan görev)
    const fin = FINAL.has(r.status);
    const doneDay = fin && r.decided_at ? new Date(r.decided_at).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }) : r.day;
    if ((r.day < from || r.day > to) && !(fin && doneDay >= from && doneDay <= to)) return false;
    const t = taskById[r.task_id];
    if (!t) return FINAL.has(r.status);
    if (t.group_id) return true; // grup satırında karar verilir
    return FINAL.has(r.status) || winEnded(taskWindow(t, null, r.day));
  });
  // Tek görevler: tekrarlılar ve henüz bitmemiş / bugüne ait tek seferlikler. Bitmiş eski görevler geçmişte görünür.
  const singles = tasks.filter((t) => {
    if (t.group_id || !forChild(t.child_ids)) return false;
    if (t.recurrence !== "once") return true;
    const rs = runs.filter((r) => r.task_id === t.id);
    if (!rs.length) return true;
    return rs.some((r) => ["open", "started", "submitted", "rejected"].includes(r.status) || r.day === today);
  });
  const [openHist, setOpenHist] = useState<string | null>(null);
  const [othersOpen, setOthersOpen] = useState(false);
  // Kanıtı (fotoğraf, ekran görüntüsü, kayıt) hâlâ duran koşular: geçmişten de açılabilir
  const [proofRuns, setProofRuns] = useState<Set<string>>(new Set());
  const [openProof, setOpenProof] = useState<string | null>(null);
  useEffect(() => {
    supabase.from("task_proofs").select("run_id").is("removed_at", null).gte("created_at", new Date(Date.now() - 45 * 86400_000).toISOString()).limit(2000)
      .then(({ data }) => setProofRuns(new Set(((data ?? []) as { run_id: string }[]).map((x) => x.run_id))));
  }, [runs]);
  const proofBtn = (r: TaskRun) =>
    proofRuns.has(r.id) ? (
      <button className={`icon-pill proof-btn ${openProof === r.id ? "on" : ""}`} title="Kanıtları göster" aria-label="Kanıtları göster" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpenProof(openProof === r.id ? null : r.id); }}>📎</button>
    ) : null;
  // Bugün kartı: bitenler (onaylanan, süresi dolan) burada değil, Görev geçmişinde. Grupta bitmemiş görev varsa grup kalır.
  const todaysOpen = todays.filter((r) => {
    const gid = taskById[r.task_id]?.group_id;
    if (!gid) return !FINAL.has(r.status);
    return todays.some((x) => x.child_id === r.child_id && taskById[x.task_id]?.group_id === gid && !FINAL.has(x.status));
  });
  const todayTaskIds = new Set(todays.map((r) => r.task_id));
  const otherSingles = singles.filter((t) => !todayTaskIds.has(t.id));
  // Geçmiş: gruptaki görevler grup adıyla tek satır
  const historyRows = useMemo(() => {
    const out: Array<{ key: string; kind: "task"; run: TaskRun } | { key: string; kind: "group"; group: TaskGroup; child: string; day: string; runs: TaskRun[]; ongoing?: boolean; allRuns?: TaskRun[] }> = [];
    const seen = new Map<string, number>();
    for (const r of history) {
      const g = groups.find((x) => x.id === taskById[r.task_id]?.group_id);
      if (!g) { out.push({ key: r.id, kind: "task", run: r }); continue; }
      const k = `${g.id}|${r.child_id}|${r.day}`;
      const i = seen.get(k);
      if (i == null) { seen.set(k, out.length); out.push({ key: k, kind: "group", group: g, child: r.child_id, day: r.day, runs: [r] }); }
      else (out[i] as { runs: TaskRun[] }).runs.push(r);
    }
    // Grup: koşul kararı verilmişse, hepsi bitmişse ya da süresi geçmişse tamamı; grup sürüyorsa sadece biten görevleri
    return out.flatMap((row): (typeof out)[number][] => {
      if (row.kind === "task") return [row];
      const gr = groupRuns.find((x) => x.group_id === row.group.id && x.child_id === row.child && x.day === row.day);
      if (gr && gr.status !== "open") return [row];
      if (row.runs.every((r) => FINAL.has(r.status))) return [row];
      const t = taskById[row.runs[0].task_id];
      if (t && winEnded(taskWindow(t, row.group, row.day))) return [row];
      const done = row.runs.filter((r) => FINAL.has(r.status));
      return done.length ? [{ ...row, runs: done, allRuns: row.runs, ongoing: true }] : [];
    });
  }, [history, groups, groupRuns, taskById]);
  const shownGroups = groups.filter((g) => forChild(g.child_ids));
  const otherGroups = shownGroups.filter((g) => !todays.some((r) => taskById[r.task_id]?.group_id === g.id));
  const selected = groups.find((g) => g.id === selectedId) ?? null;
  // Onaylanan görevde onay sırasında verilen gerçek süre gösterilir (görevde yazan değil)
  const earnedText = (r: TaskRun | null | undefined) =>
    r && r.status === "approved" && r.granted_minutes != null ? (r.granted_minutes > 0 ? `+${r.granted_minutes} dk` : "0 dk") : null;
  const taskMeta = (t: Task | undefined, status: string | null, arrow: JSX.Element | null = null, run?: TaskRun | null) => {
    const g = t?.group_id ? groups.find((x) => x.id === t.group_id) : null;
    const repeat = !!t && !g && t.recurrence !== "once";
    // Sürekli görev: bugün biten tur sayısı / günlük en fazla tur (ör. 0/15)
    let repeatCount: string | null = null;
    if (t?.recurrence === "endless" && run) {
      const max = t.daily_rounds ?? 3;
      const done = runs.filter((x) => x.task_id === t.id && x.child_id === run.child_id && x.day === run.day && ["approved", "failed", "claimed"].includes(x.status)).length;
      repeatCount = `${Math.min(done, max)}/${max}`;
    }
    return <Meta repeat={repeat} repeatCount={repeatCount} repeatTitle={t?.recurrence === "endless" ? `Sürekli görev · günde ${t.daily_rounds ?? 3} tur` : "Tekrarlı görev"} reward={earnedText(run) ?? (t ? taskRewardText(t, status) : null)} status={status} edit={<EditIcon label="Görevi düzenle" />} arrow={arrow} />;
  };
  const groupMeta = (g: TaskGroup, pr: { all: number }, status: string | null, open: boolean | null, runs?: TaskRun[]) => {
    // Onaylanan görevler varsa: onayda verilen sürelerin toplamı ("grubun tamamı" ödülünde koşul sağlanınca tamamı)
    const approved = (runs ?? []).filter((r) => r.status === "approved");
    const gr = runs?.length ? groupRuns.find((x) => x.group_id === g.id && x.child_id === runs[0].child_id && x.day === runs[0].day) : null;
    const earned = approved.length
      ? g.reward_mode === "all" && gr?.status === "met"
        ? null
        : approved.reduce((a, r) => a + Math.max(0, r.granted_minutes ?? taskById[r.task_id]?.reward_minutes ?? 0), 0)
      : null;
    return (
    <Meta
      repeat={g.recurrence !== "once"}
      repeatTitle={`Tekrarlı · ${repeatText(g)}`}
      reward={earned != null && earned < pr.all ? `+${earned}/${pr.all}${groupMinus(g, runs) ? ` · −${groupMinus(g, runs)}` : ""} dk` : groupPlusMinus(earned ?? pr.all, groupMinus(g, runs))}
      status={status}
      edit={<EditIcon label={`${g.name} grubunu düzenle`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); select(g.id); }} />}
      arrow={open == null ? null : <span className={`collapse-arrow${open ? " open" : ""}`} aria-hidden="true" />}
    />
    );
  };
  /** Aynı çocuğun aynı gün onaylanmış görevleri (özet satırında 🔗 kalanlar) */
  const doneOf = (r: TaskRun) => new Set(runs.filter((x) => x.child_id === r.child_id && x.day === r.day && (x.status === "approved" || x.status === "claimed")).map((x) => x.task_id));
  /** Gruptaki cezalar: onaylanmamış (bekleyen ya da yapılmamış) görevlerin cezası; onaylanınca düşer */
  const groupMinus = (g: TaskGroup, runs?: TaskRun[]) => {
    const list = tasks.filter((t) => t.group_id === g.id && t.active);
    if (!runs?.length) return list.reduce((a, t) => a + (t.fail_minutes ?? 0), 0);
    return runs.filter((r) => r.status !== "approved" && r.status !== "claimed").reduce((a, r) => a + (taskById[r.task_id]?.fail_minutes ?? 0), 0);
  };
  const groupPlusMinus = (plus: number, minus: number) => (minus ? `+${plus} / −${minus} dk` : plus > 0 ? `+${plus} dk` : "0 dk");
  const groupText = (g: TaskGroup, rs: TaskRun[], pr: { approved: number; need: number }) => {
    const mand = rs.filter((r) => taskById[r.task_id]?.mandatory).length;
    const parts = [`${pr.approved}/${rs.length} tamam`];
    if (mand) parts.push(`${mand} zorunlu`);
    if (g.min_count && pr.need > mand && pr.need < rs.length) parts.push(`en az ${pr.need}`);
    return parts.join(" · ");
  };

  const select = (id: string | null, tab?: string) => {
    const next = new URLSearchParams(params);
    if (id) next.set("group", id); else next.delete("group");
    if (tab) next.set("tab", tab); else next.delete("tab");
    setParams(next, { replace: true });
  };

  async function createGroup() {
    // Önce ad sorulur: vazgeçilirse boş "Yeni grup" oluşmaz
    const name = prompt("Yeni grubun adı")?.trim();
    if (!name) return;
    const kids = childFilter === "all" ? fam.children.map((c) => c.id) : [childFilter];
    const { data, error } = await supabase.from("task_groups").insert({ ...newGroup(fam.familyId ?? "", kids), name, sort: groups.length }).select().single();
    if (error) return setErr(errorText(error));
    await load();
    select((data as TaskGroup).id, "settings");
  }

  async function seedTemplates() {
    const { error } = await supabase.from("task_templates").insert(STARTER_TEMPLATES.map((t) => ({ ...t, family_id: fam.familyId })));
    if (error) setErr(errorText(error));
    load();
  }

  return (
    <div className="page wide-page">
      <header className="page-head">
        <h1 className="row gap-s">
          {selected && (
            <button className="icon-pill" aria-label="Görevlere dön" title="Görevlere dön" onClick={() => select(null)}>←</button>
          )}
          Görevler
        </h1>
        <div className="row gap-s">
          <button className="pill-btn" onClick={createGroup}>
            <Icon name="plus" size={14} /> Grup
          </button>
          <button className="pill-btn primary" onClick={() => nav(selected ? `/tasks/new?group=${selected.id}` : "/tasks/new")}>
            <Icon name="plus" size={14} /> Görev
          </button>
        </div>
      </header>
      {err && <p className="error">{err}</p>}

      {!selected && <TestApprovalCard onChanged={load} />}

      {pending.length > 0 && (
        <section className="stack" id="onay">
          <h2 className="section-title">Onay bekleyen ({pending.length})</h2>
          {pending.map((r) => (
            <ReviewCard key={r.id} run={r} task={taskById[r.task_id]} group={groups.find((g) => g.id === taskById[r.task_id]?.group_id)} childName={childName(r.child_id)} color={childColor(r.child_id)} onDone={load} />
          ))}
        </section>
      )}

      <ChildChips />

      <div className="tasks-layout">
        <main className="tasks-main">
          {selected ? (
            <>
            <TaskGroupDetail
              group={selected}
              groups={groups}
              tasks={tasks}
              runs={runs}
              groupRuns={groupRuns}
              childFilter={childFilter}
              initialTab={tabParam ?? undefined}
              onChange={load}
              onDeleted={() => { select(null); load(); }}
            />
            </>
          ) : (
            <>
              <div className="card">
                <h2>Bugün</h2>
                {!todaysOpen.length && <p className="muted small">{todays.length ? "Bugünkü görevlerin hepsi bitti. Görev geçmişinde görünür." : "Bugün için görev yok."}</p>}
                {fam.visibleChildren.filter((c) => childFilter === "all" || c.id === childFilter).map((c) => {
                  const list = todaysOpen.filter((r) => r.child_id === c.id);
                  const all = todays.filter((r) => r.child_id === c.id);
                  if (!list.length) return null;
                  return (
                    <div key={c.id} className="stack-s">
                      <button type="button" className="row gap-s" aria-expanded={!hidden.has(c.id)} onClick={() => toggleHidden(c.id)}
                        style={{ background: "none", border: 0, padding: 0, color: "inherit", textAlign: "left", cursor: "pointer", width: "100%", font: "inherit", alignItems: "center" }}>
                        <span className="dot" style={{ background: c.color, marginTop: 0 }} />
                        <b style={{ fontSize: 17 }}>{c.name}</b>
                        <span className="muted small">
                          {all.filter((r) => r.status === "approved").length}/{all.filter((r) => r.status !== "claimed").length} görev tamam{hidden.has(c.id) ? ` · ${list.length} görev gizli` : ""}
                        </span>
                        <span className="muted" style={{ marginLeft: "auto" }}>{hidden.has(c.id) ? "▸" : "▾"}</span>
                      </button>
                      {!hidden.has(c.id) && (() => {
                        const row = (r: TaskRun, sub = false) => {
                          const t = taskById[r.task_id];
                          return (
                            <div key={r.id}>
                              <Link to={t ? `/tasks/${t.id}` : "/tasks"} className={`app-row ${sub ? "hist-sub" : ""}`}>
                                <div className="grow">
                                  <b>{t?.title}</b>
                                  <div className="muted tiny">
                                    {t ? [!sub ? dayLine(t, null, r.day) : null, specText(t, tasks, fam.modes, doneOf(r))].filter(Boolean).join(" · ") : ""}
                                  </div>
                                </div>
                                {r.status !== "submitted" && proofBtn(r)}
                                {taskMeta(t, r.status, null, r)}
                              </Link>
                              {openProof === r.id && <RunProofs run={r} task={t} />}
                            </div>
                          );
                        };
                        const out: JSX.Element[] = [];
                        const done = new Set<string>();
                        for (const r of list) {
                          const g = groups.find((x) => x.id === taskById[r.task_id]?.group_id);
                          if (!g) { out.push(row(r)); continue; }
                          if (done.has(g.id)) continue;
                          done.add(g.id);
                          const rs = list.filter((x) => taskById[x.task_id]?.group_id === g.id);
                          const pr = groupProgress(g, tasks, runs, groupRuns, c.id);
                          const key = `t|${g.id}|${c.id}`;
                          const open = openHist === key;
                          out.push(
                            <div key={key} className="hist-group">
                              <div className="app-row hist-group-head" role="button" tabIndex={0} onClick={() => setOpenHist(open ? null : key)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpenHist(open ? null : key); } }} aria-expanded={open}>
                                <Folder />
                                <div className="grow">
                                  <b>{g.name}</b>
                                  <div className="muted tiny">
                                    {(() => { const t0 = taskById[rs[0].task_id]; return t0 ? dayLine(t0, g, rs[0].day) : ""; })()} · {groupText(g, rs, pr)}
                                  </div>
                                </div>
                                {groupMeta(g, pr, groupStatus(pr, rs), open, rs)}
                              </div>
                              {open && rs.map((r) => row(r, true))}
                            </div>
                          );
                        }
                        return out;
                      })()}
                    </div>
                  );
                })}
              </div>

              {/* Tüm gruplar: bugün görevi olmayan (boş, kapalı) gruplar da buradan açılıp düzenlenir / silinir */}
              {otherGroups.length > 0 && (
                <div className="card">
                  <div className="section-collapse-head collapse-title" role="button" tabIndex={0} onClick={() => setOthersOpen((v) => !v)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOthersOpen((v) => !v); } }} aria-expanded={othersOpen}>
                    <span>Diğer gruplar ({otherGroups.length}) <Info>Bugün görevi olmayan, boş ya da kapalı gruplar. Düzenlemek ya da silmek için dokun; sil düğmesi grubun ayarlarında.</Info></span>
                    <span className={`collapse-arrow${othersOpen ? " open" : ""}`} aria-hidden="true" />
                  </div>
                  {othersOpen && otherGroups.map((g) => {
                    const n = tasks.filter((t) => t.group_id === g.id).length;
                    return (
                      <div key={g.id} className="app-row">
                        <button className="row gap-s grow" style={{ background: "none", border: 0, color: "inherit", textAlign: "left", padding: 0, cursor: "pointer" }} onClick={() => select(g.id, "settings")}>
                          <Folder />
                          <div className="grow">
                            <b>{g.name}</b>
                            <div className="muted tiny">{n ? `${n} görev` : "boş"} · {repeatText(g)}{g.active ? "" : " · kapalı"}</div>
                          </div>
                        </button>
                        <button className="icon-pill" aria-label={`${g.name} grubunu sil`} title="Grubu sil" onClick={async () => {
                          if (!confirm(`"${g.name}" grubu silinsin mi?${n ? " İçindeki görevler silinmez, tek görev olarak kalır." : ""}`)) return;
                          if (n) await supabase.from("tasks").update({ group_id: null }).eq("group_id", g.id);
                          const { error } = await supabase.from("task_groups").delete().eq("id", g.id);
                          if (error) setErr(errorText(error)); else load();
                        }}>🗑</button>
                      </div>
                    );
                  })}
                </div>
              )}
              {/* "Bugün olmayan görevler" bölümü kaldırıldı: biten görevler Görev geçmişinde görünür */}
              {false && (otherGroups.length > 0 || otherSingles.length > 0) && (
                <div className="card">
                  <div className="section-collapse-head collapse-title" role="button" tabIndex={0} onClick={() => setOthersOpen((v) => !v)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOthersOpen((v) => !v); } }} aria-expanded={othersOpen}>
                    <span>Bugün olmayan görevler ({otherGroups.length + otherSingles.length}) <Info>Kapalı gruplar, bugün günü olmayan ya da ileri tarihli görevler. Düzenlemek için dokun.</Info></span>
                    <span className={`collapse-arrow${othersOpen ? " open" : ""}`} aria-hidden="true" />
                  </div>
                  {othersOpen && otherGroups.map((g) => (
                    <button key={g.id} className="app-row" onClick={() => select(g.id)}>
                      <Folder />
                      <div className="grow">
                        <b>{g.name}</b>
                        <div className="muted tiny">{tasks.filter((t) => t.group_id === g.id).length} görev · {repeatText(g)}{g.active ? "" : " · kapalı"}</div>
                      </div>
                      <Meta repeat={g.recurrence !== "once"} repeatTitle={`Tekrarlı · ${repeatText(g)}`} reward={groupPlusMinus(tasks.filter((t) => t.group_id === g.id).reduce((a, t) => a + Math.max(0, t.reward_minutes ?? 0), 0), groupMinus(g))} status={null} edit={<EditIcon label="Grubu düzenle" />} />
                    </button>
                  ))}
                  {othersOpen && otherSingles.map((t) => (
                    <Link key={t.id} to={`/tasks/${t.id}`} className="app-row">
                      <div className="grow">
                        <b>{t.title}</b>
                        <div className="muted tiny">{spanText(taskSpan(t, null))} · {t.child_ids.map(childName).join(", ")}{t.active ? "" : " · kapalı"}</div>
                      </div>
                      {taskMeta(t, null)}
                    </Link>
                  ))}
                </div>
              )}

              {rewards.length > 0 && (
                <div className="card soft">
                  <h2>Verilecek ödüller</h2>
                  {rewards.map((r) => (
                    <div className="app-row" key={r.id}>
                      <span className="dot" style={{ background: childColor(r.child_id) }} />
                      <div className="grow">
                        <b>{r.reward_text}</b>
                        <div className="muted tiny">
                          {childName(r.child_id)} · {taskById[r.task_id]?.title}
                        </div>
                      </div>
                      <button
                        className="pill-btn"
                        onClick={async () => {
                          await supabase.from("task_runs").update({ reward_delivered_at: new Date().toISOString() }).eq("id", r.id);
                          load();
                        }}
                      >
                        Verildi
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="card">
                <div className="row between wrap">
                  <h2>Görev geçmişi <Info>Yalnızca biten (onaylanan, kardeşi yapan) ya da süresi dolan görevler. Devam edenler “Bugün” bölümündedir.</Info></h2>
                  <div className="chips">
                    {(["day", "week", "month", "range"] as const).map((v) => (
                      <button key={v} className={`chip-btn ${historyView === v ? "on" : ""}`} onClick={() => setHistoryView(v)}>
                        {v === "day" ? "Bugün" : v === "week" ? "7 gün" : v === "month" ? "1 ay" : "Özel"}
                      </button>
                    ))}
                  </div>
                </div>
                {historyView === "range" && (
                  <div className="extra-row">
                    <DateField value={rangeFrom} onChange={setRangeFrom} />
                    <span className="muted">–</span>
                    <DateField value={rangeTo} onChange={setRangeTo} />
                  </div>
                )}
                {!historyRows.length && <p className="muted small">{historyView === "day" ? "Bugün biten ya da süresi dolan görev yok." : "Bu aralıkta biten görev yok."}</p>}
                {historyRows.map((row) => {
                  if (row.kind === "task") {
                    const r = row.run;
                    const t = taskById[r.task_id];
                    return (
                      <div key={row.key}>
                        <Link to={t ? `/tasks/${t.id}` : "/tasks"} className="app-row">
                          <div className="grow">
                            <b>{t?.title ?? "Görev"}</b>
                            <div className="muted tiny">{childName(r.child_id)} · {t ? winText(taskWindow(t, null, r.day)) : dShort(r.day)}</div>
                          </div>
                          {proofBtn(r)}
                          {taskMeta(t, r.status, null, r)}
                        </Link>
                        {openProof === r.id && <RunProofs run={r} task={t} />}
                      </div>
                    );
                  }
                  const gr = groupRuns.find((x) => x.group_id === row.group.id && x.child_id === row.child && x.day === row.day);
                  const pr = groupProgress(row.group, tasks, runs, groupRuns, row.child, row.day);
                  const open = openHist === row.key;
                  return (
                    <div key={row.key} className="hist-group">
                      <div className="app-row hist-group-head" role="button" tabIndex={0} onClick={() => setOpenHist(open ? null : row.key)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpenHist(open ? null : row.key); } }} aria-expanded={open}>
                        <Folder />
                        <div className="grow">
                          <b>{row.group.name}</b>
                          <div className="muted tiny">{childName(row.child)} · {(() => { const t0 = taskById[row.runs[0].task_id]; return t0 ? winText(taskWindow(t0, row.group, row.day)) : dShort(row.day); })()} · {groupText(row.group, row.allRuns ?? row.runs, pr)}{gr?.status === "met" ? " · koşul sağlandı" : gr?.status === "failed" ? " · koşul sağlanmadı" : ""}{row.ongoing ? " · grup devam ediyor" : ""}</div>
                        </div>
                        {groupMeta(row.group, pr, groupStatus(gr ? { status: gr.status } : pr, row.allRuns ?? row.runs), open, row.allRuns ?? row.runs)}
                      </div>
                      {open && row.runs.map((r) => {
                        const t = taskById[r.task_id];
                        return (
                          <div key={r.id}>
                          <Link to={t ? `/tasks/${t.id}` : "/tasks"} className="app-row hist-sub">
                            <div className="grow">
                              <b>{t?.title ?? "Görev"}</b>
                              <div className="muted tiny">{t ? specText(t, tasks, fam.modes, doneOf(r)) : ""}{r.granted_minutes ? ` · ${r.granted_minutes} dk verildi` : ""}</div>
                            </div>
                            {proofBtn(r)}
                            {taskMeta(t, r.status, null, r)}
                          </Link>
                          {openProof === r.id && <RunProofs run={r} task={t} />}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>

              <div className="card">
                <div className="section-collapse-head collapse-title" role="button" tabIndex={0} onClick={() => setTemplatesOpen((v) => !v)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setTemplatesOpen((v) => !v); } }} aria-expanded={templatesOpen}>
                  <span>Şablonlar <Info>Sık verilen görevler. Bir şablonu açınca ayarları hazır yeni görev formu açılır.</Info></span>
                  <span className={`collapse-arrow${templatesOpen ? " open" : ""}`} aria-hidden="true" />
                </div>
                {templatesOpen && templates.map((t) => (
                  <div className="app-row" key={t.id}>
                    <div className="grow">
                      <b>{t.title}</b>
                      <div className="muted tiny">
                        {PROOF_LABEL[t.proof]}
                        {t.reward_minutes != null ? ` · ${t.reward_minutes > 0 ? "+" : ""}${minutesText(t.reward_minutes)}` : ""}
                        {t.reward_text ? ` · ${t.reward_text}` : ""}
                      </div>
                    </div>
                    <button className="pill-btn" onClick={() => nav(`/tasks/new?template=${t.id}`)}>
                      Ver
                    </button>
                    <button
                      className="icon-btn"
                      aria-label="Şablonu sil"
                      onClick={async () => {
                        if (!confirm(`"${t.title}" şablonu silinsin mi?`)) return;
                        await supabase.from("task_templates").delete().eq("id", t.id);
                        load();
                      }}
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  </div>
                ))}
                {templatesOpen && !templates.length && (
                  <button className="pill-btn" onClick={seedTemplates}>
                    Hazır şablonları ekle (Odanı topla, Ödevini yap…)
                  </button>
                )}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

/** Bir görev koşusunun kanıtları (onaydan sonra da, silinene kadar): fotoğraf, ekran görüntüsü, kayıtlar */
function RunProofs({ run, task }: { run: TaskRun; task?: Task }) {
  const [proofs, setProofs] = useState<Array<TaskProof & { url?: string; thumb?: string }> | null>(null);
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("task_proofs").select("*").eq("run_id", run.id).neq("stage", "record").is("removed_at", null).order("attempt").order("created_at");
      const list = (data ?? []) as TaskProof[];
      const links = list.length ? await mediaLinks(list.map((p) => p.path), 3600) : [];
      setProofs(list.map((p, i) => ({ ...p, ...links[i] })));
    })();
  }, [run.id]);
  return (
    <div className="run-proofs">
      {proofs == null ? <p className="muted small">Yükleniyor…</p> : proofs.length > 0 && <ProofGrid proofs={proofs} attempt={run.attempts} />}
      <RecordingList runId={run.id} />
      {proofs != null && !proofs.length && !task?.record_minutes && !task?.screen_record_minutes && <p className="muted small">Kanıt kalmamış (saklama süresi dolmuş).</p>}
    </div>
  );
}

function ReviewCard({ run, task, group, childName, color, onDone }: { run: TaskRun; task?: Task; group?: TaskGroup; childName: string; color: string; onDone: () => void }) {
  const [proofs, setProofs] = useState<(TaskProof & { url?: string; thumb?: string })[]>([]);
  const [showProofs, setShowProofs] = useState(false);
  // Testten kazanılan (onay bekleyen) süre varsa o gelir
  const [minutes, setMinutes] = useState(String(run.granted_minutes ?? task?.reward_minutes ?? ""));
  const [validity, setValidity] = useState<RewardValidity>(task?.reward_validity ?? "today");
  const [date, setDate] = useState(todayISO("Europe/Berlin", 1));
  const fam = useFamily();
  const [sectionId, setSectionId] = useState<string>((task as (Task & { reward_section_id?: string | null }) | undefined)?.reward_section_id ?? "");
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [notes, setNotes] = useState<{ attempt: number; note: string | null }[]>([]);

  useEffect(() => {
    (async () => {
      // Bütün denemelerin kanıtları (reddedilenler de) ve her reddin notu
      const [{ data }, { data: nt }] = await Promise.all([
        supabase.from("task_proofs").select("*").eq("run_id", run.id).neq("stage", "record").is("removed_at", null).order("attempt").order("created_at"),
        supabase.from("task_run_notes").select("attempt, note").eq("run_id", run.id).order("attempt"),
      ]);
      setNotes((nt ?? []) as { attempt: number; note: string | null }[]);
      const list = (data ?? []) as TaskProof[];
      if (!list.length) return setProofs([]);
      const links = await mediaLinks(list.map((p) => p.path), 600);
      setProofs(list.map((p, i) => ({ ...p, ...links[i] })));
    })();
  }, [run.id, run.attempts]);

  async function decide(approve: boolean) {
    setBusy(true);
    setErr("");
    const { data, error } = await supabase.rpc("parent_decide_run", {
      p_run: run.id,
      p_approve: approve,
      p_note: approve ? null : note,
      p_minutes: approve && minutes ? Number(minutes) : approve ? 0 : null,
      p_validity: approve ? validity : null,
      p_date: approve && validity === "date" ? date : null,
      p_expires: null,
    });
    if (error) {
      setErr(errorText(error));
      setBusy(false);
      return;
    }
    // Süre nereye eklensin: görevin varsayılanından farklı seçildiyse verilen süreyi güncelle
    const def = (task as (Task & { reward_section_id?: string | null }) | undefined)?.reward_section_id ?? "";
    if (approve && validity !== "wallet" && validity !== "vault" && sectionId !== def) {
      await supabase.from("time_grants").update({ section_id: sectionId || null }).eq("task_run_id", run.id);
    }
    // Kasa seçimi onayda değiştirildiyse süreyi ona göre işaretle
    if (approve) await supabase.from("time_grants").update({ vault: validity === "vault" }).eq("task_run_id", run.id);
    // Kanıtlar karar verilince hemen silinir (sunucu da 15 dk'da bir kontrol eder).
    const paths = (data ?? []) as string[];
    const stPaths = paths.filter((p) => !p.includes("/od:"));
    if (stPaths.length) await supabase.storage.from("orbit-proofs").remove(stPaths);
    setBusy(false);
    onDone();
  }

  const nBefore = proofs.filter((p) => p.stage === "before").length;
  const nAfter = proofs.filter((p) => p.stage !== "before" && p.stage !== "screenshot" && p.attempt === run.attempts).length;
  const nShots = proofs.filter((p) => p.stage === "screenshot").length;

  return (
    <div className="card attention">
      <div className="row gap-s">
        <span className="dot" style={{ background: color, marginTop: 0 }} />
        <b className="grow">
          {childName} · {task?.title}
        </b>
        <span className="muted tiny">{relTime(run.submitted_at)}</span>
      </div>
      {task?.description && <p className="muted small">{task.description}</p>}
      {(task?.record_minutes != null || task?.screen_record_minutes != null) && <RecordingList runId={run.id} />}
      {proofs.length > 0 ? (
        <>
          <button type="button" className={`proof-toggle ${showProofs ? "on" : ""}`} onClick={() => setShowProofs(!showProofs)} aria-expanded={showProofs}>
            <span>📷 Fotoğraflar</span>
            <span className="muted small">{[nBefore && `Öncesi ${nBefore}`, nAfter && `Sonrası ${nAfter}`, nShots && `Ekran ${nShots}`].filter(Boolean).join(" · ")}</span>
            <span className="grow" />
            <span aria-hidden>{showProofs ? "▴" : "▾"}</span>
          </button>
          {showProofs && <ProofGrid proofs={proofs} attempt={run.attempts} notes={notes} />}
        </>
      ) : (
        task?.proof !== "none" && <p className="muted small">Kanıt bulunamadı.</p>
      )}
      {!rejecting ? (
        <>
          <div className="extra-group">
            <span className="pop-label">ÖDÜL</span>
            <div className="extra-row">
              <MinuteStepper value={Number(minutes) || 0} onChange={(v) => setMinutes(String(v))} max={1440} label="Ödül dakikası" />
              {!group && (
                <div className="chips">
                  {(Object.keys(VALIDITY_LABEL) as RewardValidity[]).filter((v) => ["today", "wallet", "vault"].includes(v) || v === validity).map((v) => (
                    <button key={v} type="button" className={`chip-btn ${validity === v ? "on" : ""}`} onClick={() => setValidity(v)}>{VALIDITY_LABEL[v]}</button>
                  ))}
                </div>
              )}
            </div>
            {group && <span className="muted tiny">“{group.name}” grubunda: süre grubun koşulu sağlanınca açılır{group.sequential ? "; onaylayınca sıradaki görev açılır" : ""}.</span>}
          </div>
          {!group && validity === "date" && <DateField value={date} onChange={(v) => setDate(v)} />}
          {!group && validity !== "wallet" && validity !== "vault" && Number(minutes) > 0 && (
            <label className="field compact">
              <span>Nereye eklensin</span>
              <select className="compact-select" value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
                <option value="">Gün boyu</option>
                {fam.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {fam.profiles.find((p) => p.id === s.profile_id)?.name} · {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {task?.reward_text && <p className="small">Ödül: {task.reward_text}</p>}
          {err && <p className="error">{err}</p>}
          <div className="extra-actions">
            <button className="pill-btn minus" disabled={busy} onClick={() => setRejecting(true)}>
              <Icon name="x" size={14} /> Reddet
            </button>
            <span className="grow" />
            <button className="pill-btn primary" disabled={busy} onClick={() => decide(true)}>
              <Icon name="check" size={14} /> Onayla
            </button>
          </div>
        </>
      ) : (
        <>
          <input className="compact-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Neden? Çocuk görecek · ör. Masanın altı hâlâ dağınık" autoFocus />
          {err && <p className="error">{err}</p>}
          <div className="extra-actions">
            <button className="pill-btn" disabled={busy} onClick={() => setRejecting(false)}>
              Vazgeç
            </button>
            <span className="grow" />
            <button className="pill-btn primary" disabled={busy} onClick={() => decide(false)}>
              Geri gönder
            </button>
          </div>
        </>
      )}
    </div>
  );
}
