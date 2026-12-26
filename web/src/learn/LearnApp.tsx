import { type CSSProperties, createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { TestRunner } from "./TestRunner";
import { useFamily } from "../lib/family";
import { bridge, deviceProfile, deviceSrc, embedded, parentSrc, type Lock, type Run, type Src } from "./source";
import { MathPara, MathSolution } from "../components/MathText";
import "./learn.css";
import { SUBJECTS, buildLesson, subjectOf, type Card, type Deck, type Item } from "./data";
import { Question, SELF_FINISH, SWIPE, TEACHING, TYPE_LABEL, questionTitle, type QItem, type Result } from "./Questions";

/* ================= ayarlar ================= */
type Settings = { last?: string; theme: "system" | "light" | "dark"; path: "list" | "yol"; scale: number; bg: "plain" | "space" | "ocean" | "forest" | "sunset" | "candy" | "photo"; accent: string; sound: boolean; reduce: boolean; child: string | null };
const DEF: Settings = { theme: "dark", path: "yol", scale: 1, bg: "space", accent: "#6E9BFF", sound: true, reduce: false, child: null };
const KEY = "orbit.learn.settings";
const PHOTO = "orbit.learn.photo";
function loadSettings(): Settings { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return DEF; } }
const Ctx = createContext<{ s: Settings; set: (p: Partial<Settings>) => void; photo: string | null; setPhoto: (v: string | null) => void; dark: boolean }>(null!);
const useS = () => useContext(Ctx);

const SCALES = [0.9, 1, 1.12, 1.25];
const SCALE_NAMES = ["Küçük", "Normal", "Büyük", "Çok büyük"];
const ACCENTS = ["#6E9BFF", "#F2706B", "#5FCB7A", "#A98BFF", "#FFC857"];
const BGS: Record<string, { dark: string; light: string; name: string }> = {
  plain: { dark: "none", light: "none", name: "Düz" },
  space: { dark: "radial-gradient(circle at 85% 40%, #3A2D7A 0, rgba(58,45,122,0) 38%), radial-gradient(circle at 10% 80%, #1E4E6B 0, rgba(30,78,107,0) 40%), linear-gradient(180deg, #1A1640 0%, #121A3A 55%, #0F2233 100%)", light: "linear-gradient(180deg, #ECE8FF 0%, #E2ECFF 100%)", name: "Uzay" },
  ocean: { dark: "linear-gradient(180deg, #164B63 0%, #0E2233 100%)", light: "linear-gradient(180deg, #DDF2F8 0%, #C9E7F0 100%)", name: "Okyanus" },
  forest: { dark: "linear-gradient(180deg, #1F4A33 0%, #0F2219 100%)", light: "linear-gradient(180deg, #E4F5E7 0%, #CFE9D5 100%)", name: "Orman" },
  sunset: { dark: "radial-gradient(circle at 85% 10%, rgba(255,154,90,0.6) 0, rgba(255,154,90,0) 45%), radial-gradient(circle at 10% 60%, rgba(242,85,122,0.4) 0, rgba(242,85,122,0) 45%), linear-gradient(180deg, #6A2A5A 0%, #3A1F55 55%, #1A1438 100%)", light: "linear-gradient(180deg, #FFE4D6 0%, #FFD6E4 100%)", name: "Gün batımı" },
  candy: { dark: "radial-gradient(circle at 90% 25%, rgba(255,143,177,0.6) 0, rgba(255,143,177,0) 45%), radial-gradient(circle at 10% 85%, rgba(70,194,180,0.4) 0, rgba(70,194,180,0) 45%), linear-gradient(180deg, #5A2A7A 0%, #3A2470 55%, #221A4F 100%)", light: "linear-gradient(180deg, #FBE4FF 0%, #E4E8FF 100%)", name: "Şeker" },
};
const HERO: Record<string, string> = {
  fr: "radial-gradient(circle at 92% 0%, rgba(255,200,87,0.55) 0, rgba(255,200,87,0) 45%), linear-gradient(135deg, #C93C36 0%, #A8335A 55%, #6E2A7A 100%)",
  math: "radial-gradient(circle at 92% 0%, rgba(120,230,255,0.45) 0, rgba(120,230,255,0) 45%), linear-gradient(135deg, #2F5BD3 0%, #3B3FB0 55%, #4A2A8A 100%)",
  bio: "radial-gradient(circle at 92% 0%, rgba(255,230,120,0.45) 0, rgba(255,230,120,0) 45%), linear-gradient(135deg, #1F8A4C 0%, #17705E 55%, #155866 100%)",
  en: "radial-gradient(circle at 92% 0%, rgba(255,255,255,0.35) 0, rgba(255,255,255,0) 45%), linear-gradient(135deg, #168F86 0%, #1B6F8C 100%)",
  de: "radial-gradient(circle at 92% 0%, rgba(255,255,255,0.35) 0, rgba(255,255,255,0) 45%), linear-gradient(135deg, #B9771A 0%, #9A4F1E 100%)",
};

/* ================= veri ================= */
type Store = { decks: Deck[]; stars: Record<string, number>; loading: boolean; reloadStars: () => void; locks: Lock[]; reloadLocks: () => void };
const DataCtx = createContext<Store>(null!);
const useData = () => useContext(DataCtx);

const I = ({ d, size = 24, sw = 2, fill = "none", color = "currentColor" }: { d: string; size?: number; sw?: number; fill?: string; color?: string }) =>
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={fill === "none" ? color : "none"} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const IC = {
  back: "M15 6l-6 6 6 6", close: "M6 6l12 12M18 6L6 18", play: "M8 5l11 7-11 7z", check: "M5 12l5 5 9-10",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z", book: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1",
  exit: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10", cog: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z", house: "M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10", tasks: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2", bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z",
  trophy: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3", camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6", arrow: "M5 12h14M13 6l6 6-6 6",
};

/* ================= kök ================= */
const SrcCtx = createContext<Src>(null!);
const useSrc = () => useContext(SrcCtx);

/** Panelden: ebeveyn, test profiliyle çalışır (çocukların istatistikleri etkilenmez) */
export default function LearnApp() {
  const fam = useFamily();
  const nav = useNavigate();
  const test = fam.children.find((c) => c.is_test);
  const src = useMemo(() => parentSrc(fam.familyId, test?.id ?? null, test ? (test.profile_nickname || test.name) : "", () => nav("/")), [fam.familyId, test?.id]);
  return <LearnRoot src={src} />;
}

/** Çocuğun telefonundaki Orbit uygulamasından (WebView) */
export function DeviceLearnApp() {
  const [src, setSrc] = useState<Src | null>(null);
  useEffect(() => { deviceProfile().then((p) => setSrc(deviceSrc(p?.child_id ?? null, p?.name ?? ""))); }, []);
  if (!src) return <div className="lx"><div className="lx-app" style={{ alignItems: "center", justifyContent: "center" }}><span className="lx-muted">Yükleniyor…</span></div></div>;
  return <LearnRoot src={src} />;
}
export const isDevice = () => !!bridge();

function LearnRoot({ src }: { src: Src }) {
  const nav = useNavigate();
  const loc = useLocation();
  const backRef = useRef<(() => boolean) | null>(null);
  const [s, setS] = useState<Settings>(loadSettings);
  const [photo, setPhotoState] = useState<string | null>(() => { try { return localStorage.getItem(PHOTO); } catch { return null; } });
  const set = (p: Partial<Settings>) => setS((o) => { const n = { ...o, ...p }; try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* yoksay */ } return n; });
  const setPhoto = (v: string | null) => { setPhotoState(v); try { v ? localStorage.setItem(PHOTO, v) : localStorage.removeItem(PHOTO); } catch { /* kota */ } };
  const sysDark = typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const dark = s.theme === "dark" || (s.theme === "system" && !!sysDark);

  // Orbit (telefon) görünüm ayarları: renk, arka plan, yazı boyutu Orbit'ten gelir
  useEffect(() => {
    const apply = (j: string) => { try { const o = JSON.parse(j); setS((x) => ({ ...x, theme: "dark", accent: o.accent ?? x.accent, bg: o.bg ?? x.bg, scale: typeof o.scale === "number" ? o.scale : x.scale })); if (o.photo) setPhotoState(o.photo); } catch { /* yoksay */ } };
    const w = window as unknown as { lxLook?: (j: string) => void };
    if (!src.device) return;
    w.lxLook = apply;
    const b = bridge(); if (b?.look) apply(b.look());
    return () => { delete w.lxLook; };
  }, [src.device]);
  const childId = src.childId;
  const [decks, setDecks] = useState<Deck[]>([]);
  const [stars, setStars] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  useEffect(() => { if (!src.ready) return; src.decks().then((d) => { setDecks(d); setLoading(false); }); }, [src]);
  const reloadStars = () => { src.stars(decks.map((d) => d.id)).then(setStars); };
  const [locks, setLocks] = useState<Lock[]>([]);
  const reloadLocks = () => { src.lock?.get().then(setLocks).catch(() => undefined); };
  useEffect(reloadLocks, [src, loc.pathname === "/learn"]);
  useEffect(reloadStars, [childId, decks.length]);
  // Orbit alt menüsü: ders ve test sırasında gizli
  useEffect(() => { if (embedded()) bridge()?.nav?.(!/\/(run|test)\//.test(loc.pathname)); }, [loc.pathname]);
  // Telefonun geri tuşu: bir üst ekrana (Orbit köprüsü window.lxBack çağırır)
  useEffect(() => {
    const w = window as unknown as { lxBack?: () => string };
    w.lxBack = () => {
      if (backRef.current && backRef.current()) return "handled";
      const p = loc.pathname.replace(/\/+$/, "");
      if (p === "/learn" || p === "") return "exit";
      const m = p.match(/^\/learn\/run\/([^/]+)/);
      if (m) { const d = decks.find((x) => x.id === m[1]); nav(d ? `/learn/s/${d.subject}` : "/learn"); return "handled"; }
      nav("/learn"); return "handled";
    };
    return () => { delete w.lxBack; };
  }, [loc.pathname, decks]);

  const style = { "--scale": String(SCALES[s.scale] ?? 1), "--primary": s.accent } as CSSProperties;
  return (
    <SrcCtx.Provider value={src}>
    <Ctx.Provider value={{ s: { ...s, child: childId }, set, photo, setPhoto, dark }}>
      <DataCtx.Provider value={{ decks, stars, loading, reloadStars, locks, reloadLocks }}>
        <div className={"lx" + (dark ? "" : " light") + (s.reduce ? " nomotion" : "") + (embedded() ? " embedded" : "")} style={style}>
          <div className="lx-app">
            <Routes>
              <Route index element={<Home />} />
              <Route path="s/:code" element={<SubjectScreen />} />
              <Route path="run/:deck" element={<Runner />} />
              <Route path="settings" element={<SettingsScreen />} />
              <Route path="tasks" element={<TasksScreen />} />
              <Route path="test/:run" element={src.test ? <TestRunner api={src.test} color={(c) => subjectOf(c).color} onBack={() => { const b = bridge(); if (embedded() && b?.openTasks && new URLSearchParams(loc.search).get("o") === "1") { nav("/learn"); b.openTasks(); } else nav("/learn/tasks"); }} setBack={(fn) => { backRef.current = fn; }} /> : <Home />} />
            </Routes>
          </div>
        </div>
      </DataCtx.Provider>
    </Ctx.Provider>
    </SrcCtx.Provider>
  );
}

function Background({ on = true }: { on?: boolean }) {
  const { s, photo, dark } = useS();
  if (!on || s.bg === "plain") return null;
  if (s.bg === "photo" && photo) return <div className="lx-bgimg photo" style={{ backgroundImage: `url(${photo})` }} />;
  const b = BGS[s.bg] ?? BGS.plain;
  return <div className="lx-bgimg" style={{ background: dark ? b.dark : b.light }} />;
}

function Nav({ on }: { on: "home" | "study" | "tasks" | "settings" }) {
  return <NavBar on={on} />;
}
function NavBar({ on }: { on: "home" | "study" | "tasks" | "settings" }) {
  const nav = useNavigate();
  const { s } = useS();
  const { decks } = useData();
  const src = useSrc();
  const study = s.last && decks.some((d) => d.subject === s.last) ? s.last : (SUBJECTS.find((x) => decks.some((d) => d.subject === x.code))?.code ?? "fr");
  return (
    <nav className="lx-nav icons" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
      <Link to="/learn" aria-label="Ana sayfa" className={on === "home" ? "on" : ""}><span className="lx-navbtn home"><I d={IC.house} size={26} sw={2.4} /></span></Link>
      <button aria-label="Çalış" className={on === "study" ? "on" : ""} onClick={() => nav(`/learn/s/${study}`)}><span className="lx-navbtn play"><I d={IC.play} size={26} fill="currentColor" /></span></button>
      <Link to="/learn/tasks" aria-label="Görevler" className={on === "tasks" ? "on" : ""}><span className="lx-navbtn tasks"><I d={IC.tasks} size={26} sw={2.4} /></span></Link>
      {src.device && bridge()?.openSettings
        ? <button aria-label="Ayarlar" onClick={() => bridge()!.openSettings!()}><span className="lx-navbtn gear"><I d={IC.cog} size={26} sw={2.2} /></span></button>
        : <Link to="/learn/settings" aria-label="Ayarlar" className={on === "settings" ? "on" : ""}><span className="lx-navbtn gear"><I d={IC.cog} size={26} sw={2.2} /></span></Link>}
    </nav>
  );
}

function TasksScreen() {
  const { s } = useS();
  const src = useSrc();
  const nav = useNavigate();
  const [runs, setRuns] = useState<Run[] | null>(null);
  useEffect(() => {
    src.runs().then(setRuns);
  }, [s.child]);
  // Yalnız ders görevleri: Ders · test, Öğrenme yolu, kelime kartı. Tekrarlı görevler tek satır (bugün yapılan / hedef)
  const isOpen = (r: Run) => ["open", "started", "rejected"].includes(r.status);
  type G = { key: string; run: Run; open: Run | null; done: number; target: number | null };
  const groups: G[] = [];
  const byKey = new Map<string, G>();
  for (const r of runs ?? []) {
    const t = r.tasks; if (!t || !(t.test_id || t.path_lessons || t.vocab_cards)) continue;
    const key = r.task_id + ":" + r.day;
    let g = byKey.get(key);
    if (!g) { g = { key, run: r, open: null, done: 0, target: (t.daily_rounds ?? 0) > 1 ? t.daily_rounds : null }; byKey.set(key, g); groups.push(g); }
    if (isOpen(r) && !g.open) g.open = r;
    if (r.status === "approved") g.done++;
  }
  const open = groups.filter((g) => g.open);
  const done = groups.filter((g) => !g.open).slice(0, 20);
  const [showDone, setShowDone] = useState(false);
  const act = (g: G) => {
    const r = g.open; const t = g.run.tasks; if (!r || !t) return null;
    if (t.test_id) return src.test ? () => nav(`/learn/test/${r.id}`) : null;
    if (t.path_lessons) return () => nav(`/learn/s/${t.path_subject || s.last || "fr"}`);
    if (t.vocab_cards) return () => nav("/learn/s/fr");
    return null;
  };
  const Row = ({ g }: { g: G }) => {
    const t = g.run.tasks!; const ok = !g.open; const go = act(g);
    const color = ok ? "var(--good)" : t.path_lessons ? subjectOf(t.path_subject || "math").color : t.vocab_cards ? subjectOf("fr").color : "#A98BFF";
    const kind = t.test_id ? "Test" : t.path_lessons ? `${t.path_lessons} ders` : `${t.vocab_cards} kart`;
    const st = (g.open ?? g.run).status;
    return (
      <button className="lx-row" style={{ width: "100%", textAlign: "left", color: "var(--text)", border: 0, opacity: ok ? 0.75 : 1 }} disabled={!go} onClick={() => go?.()}>
        <span className="lx-row-ic" style={{ background: color }}><I d={ok ? IC.check : t.test_id ? IC.tasks : IC.book} size={20} color="#10131F" /></span>
        <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
          <span className="lx-row-t">{t.title}</span>
          <span className="lx-small lx-muted">{kind}{t.reward_minutes ? ` · +${t.reward_minutes} dk` : ""}{ok && g.run.day !== new Date().toISOString().slice(0, 10) ? ` · ${g.run.day.slice(8, 10)}.${g.run.day.slice(5, 7)}` : ""}{st === "submitted" ? " · onay bekliyor" : st === "rejected" ? " · tekrar yap" : ""}</span>
        </span>
        {g.target && <span className="lx-chip" style={{ height: 30, padding: "0 10px", fontSize: "0.875em", color: g.done >= g.target ? "var(--good)" : "var(--text)" }}>{g.done}/{g.target}</span>}
        {go && <I d={IC.play} size={18} fill="var(--text)" />}
      </button>
    );
  };
  return (
    <>
      <Background />
      <div className="lx-scroll">
        <div className="lx-top"><h1 className="lx-h1">Görevler</h1></div>
        <div className="lx-pad" style={{ display: "flex", flexDirection: "column", gap: 10, position: "relative" }}>
          {runs === null && <span className="lx-muted">Yükleniyor…</span>}
          {runs !== null && open.length === 0 && <div className="lx-card">Şu an açık ders görevin yok.</div>}
          {open.map((g) => <Row key={g.key} g={g} />)}
          {done.length > 0 && (
            <button onClick={() => setShowDone(!showDone)} aria-expanded={showDone}
              style={{ marginTop: 12, display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 44, padding: "0 4px", background: "transparent", border: 0, color: "var(--muted)" }}>
              <span className="lx-over">Tamamlananlar ({done.length})</span>
              <I d={showDone ? IC.up : IC.down} size={20} sw={2.4} />
            </button>
          )}
          {showDone && done.map((g) => <Row key={g.key} g={g} />)}
        </div>
      </div>
      <Nav on="tasks" />
    </>
  );
}

/* ================= Dersler ================= */
function Home() {
  const { s } = useS();
  const src = useSrc();
  const { decks, stars, loading, locks } = useData();
  const nav = useNavigate();
  const child = src.childName ? { name: src.childName, profile_nickname: "" } : null;
  const bySub = (code: string) => decks.filter((d) => d.subject === code);
  const next = useMemo(() => {
    for (const sub of SUBJECTS) { const d = bySub(sub.code).find((x) => (stars[x.id] ?? 0) === 0); if (d) return { sub, d }; }
    return null;
  }, [decks, stars]);
  return (
    <>
      <Background />
      <div className="lx-scroll">
        <div className="lx-top">
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            {<button className="lx-round" aria-label="Çık" style={{ background: "var(--surface2)", color: "var(--text)" }} onClick={src.exit}><I d={IC.back} size={20} sw={2.4} /></button>}
            <h1 className="lx-h1" style={{ fontSize: "1.5em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Merhaba{child ? " " + (child.profile_nickname || child.name) : ""}</h1>
          </div>
          {child && <span className="lx-chip" style={{ color: "#FFC857" }}>{Object.values(stars).filter((n) => n > 0).length} konu ✓</span>}
        </div>
        {locks.filter((lk) => lk.status !== "cleared").map((lk) => <div key={lk.id} className="lx-pad" style={{ paddingTop: 12, position: "relative" }}><EksikCard lk={lk} /></div>)}
        {next && (
          <div className="lx-pad" style={{ paddingTop: 12, position: "relative" }}>
            <button className="lx-today" style={{ width: "100%", border: 0, textAlign: "left", color: "var(--text)" }} onClick={() => nav(`/learn/run/${next.d.id}`)}>
              <span className="lx-today-ic" style={{ background: next.sub.color }}><I d={IC.play} fill="#10131F" size={16} /></span>
              <span style={{ minWidth: 0, flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontWeight: 800, fontSize: "1.125em" }}>
{next.sub.name} · {shortName(next.d)}
              </span>
              <I d={IC.arrow} size={18} sw={2.4} color="var(--on-primary-c)" />
            </button>
          </div>
        )}
        <div className="lx-pad" style={{ padding: "20px 20px 8px", display: "flex", justifyContent: "space-between", alignItems: "baseline", position: "relative" }}>
          <h2 className="lx-h2">Tüm dersler</h2>
          {loading && <span className="lx-small lx-muted">yükleniyor…</span>}
        </div>
        <div className="lx-pad lx-grid" style={{ position: "relative" }}>
          {SUBJECTS.map((sub) => {
            const list = bySub(sub.code);
            const done = list.filter((d) => (stars[d.id] ?? 0) > 0).length;
            const has = list.length > 0;
            return (
              <button key={sub.code} className="lx-tile" disabled={!has} style={{ opacity: has ? 1 : 0.5, color: "var(--text)" }} onClick={() => nav(`/learn/s/${sub.code}`)}>
                <span className="lx-tile-row">
                  <span className="lx-tile-ic" style={{ background: sub.color }}><I d={sub.icon} size={20} sw={2.2} color="#10131F" /></span>
                  <span className="lx-tile-name">{sub.name}</span>
                </span>
                <span className="lx-bar"><span style={{ width: has ? `${Math.round((done / list.length) * 100)}%` : 0, background: sub.color }} /></span>
              </button>
            );
          })}
        </div>
      </div>
      <Nav on="home" />
    </>
  );
}

/* ================= Eksiklerim ================= */
function EksikCard({ lk }: { lk: Lock }) {
  const nav = useNavigate();
  return (
    <div className="lx-card" style={{ border: "2px solid #FF9A5A", display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ fontSize: 26 }}>🎯</span>
        <span style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
          <span style={{ fontWeight: 900, fontSize: "1.05em" }}>Eksiklerim · {subjectOf(lk.subject).name}</span>
          <span className="lx-small lx-muted">{lk.status === "retest" ? "Konular tamam! Tekrar testini geçince testler açılır." : "Bu konuları çalış, sonra tekrar testi açılır."}</span>
        </span>
      </div>
      {lk.topics.map((tp) => <TopicRow key={tp.id} lk={lk} tp={tp} />)}
      {lk.status === "retest" && <button className="lx-btn" onClick={() => nav(`/learn/test/lock:${lk.id}`)}>Tekrar testine başla</button>}
    </div>
  );
}
function TopicRow({ lk, tp, free }: { lk: Lock; tp: Lock["topics"][number]; free?: boolean }) {
  const nav = useNavigate();
  const done = tp.done && !free;
  return (
    <button className="lx-row" disabled={done} style={{ width: "100%", textAlign: "left", color: "var(--text)", border: 0, background: "var(--surface2)" }}
      onClick={() => nav(`/learn/run/${tp.id}?fix=${lk.id}`)}>
      <span className="lx-row-ic" style={{ background: done ? "var(--good)" : subjectOf(lk.subject).color }}><I d={done ? IC.check : IC.play} size={18} fill={done ? "none" : "#10131F"} color="#10131F" /></span>
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <span className="lx-row-t">{shortName({ name: tp.name, book: tp.book } as Deck)}</span>
        <span className="lx-small lx-muted">{done ? "Tamamlandı" : free ? `${tp.wrong.length} hatalı soru · tekrar et` : `${tp.wrong.length} hatalı soru · %80 ile bitir`}</span>
      </span>
    </button>
  );
}

/* ================= Ders içi ================= */
const unitName = (code: string, n: number | null) => (n == null ? "Diğer" : code === "fr" || code === "en" ? `Unité ${n}` : `Kapitel ${n}`);

function SubjectScreen() {
  const { code = "" } = useParams();
  const { s, set } = useS();
  useEffect(() => { if (code && s.last !== code) set({ last: code }); }, [code]);
  const { decks, stars } = useData();
  const nav = useNavigate();
  const sub = subjectOf(code);
  const list = decks.filter((d) => d.subject === code);
  const [tab, setTab] = useState<"path" | "topics" | "tests">("path");
  const { locks } = useData();
  const myLocks = locks.filter((l) => l.subject === code);
  const active = myLocks.filter((l) => l.status !== "cleared");
  // geçmiş tekrarlar: kilidi açılmış konular (her konu bir kez, en yenisi)
  const past = (() => {
    const seen = new Set(active.flatMap((l) => l.topics.map((t) => t.id)));
    const out: { lk: Lock; tp: Lock["topics"][number] }[] = [];
    for (const l of [...myLocks].filter((x) => x.status === "cleared").reverse()) for (const tp of l.topics) if (!seen.has(tp.id)) { seen.add(tp.id); out.push({ lk: l, tp }); }
    return out;
  })();
  const firstOpen = list.find((d) => (stars[d.id] ?? 0) === 0) ?? list[0];
  const units = useMemo(() => {
    const m = new Map<string, Deck[]>();
    list.forEach((d) => { const k = String(d.unit_no ?? "x"); m.set(k, [...(m.get(k) ?? []), d]); });
    return [...m.values()];
  }, [list]);
  const book = list.find((d) => d.book)?.book;
  const doneCount = list.filter((d) => (stars[d.id] ?? 0) > 0).length;
  return (
    <>
      <Background on={tab === "path"} />
      <div className="lx-hero" style={{ background: HERO[code] ?? HERO.math }}>
        <svg aria-hidden="true" width="300" height="130" viewBox="0 0 300 130" style={{ position: "absolute", right: 0, top: 0, pointerEvents: "none" }}><g fill="none" stroke="#FFFFFF" strokeOpacity="0.16" strokeWidth="2"><circle cx="270" cy="24" r="44" /><circle cx="270" cy="24" r="68" /><path d="M150 112c20-18 40-18 60 0s40 18 60 0" /></g></svg>
        <div className="lx-hero-row">
          <button className="lx-round" aria-label="Geri" onClick={() => nav("/learn")}><I d={IC.back} size={20} sw={2.4} /></button>
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
            <h1 style={{ margin: 0, fontSize: "1.4em", fontWeight: 800, lineHeight: 1.15 }}>{sub.name}</h1>
            <span style={{ fontSize: "0.8125em", fontWeight: 700, opacity: 0.9, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{book ?? ""}</span>
          </div>
          <span className="lx-hero-pill">{doneCount}/{list.length} konu</span>
        </div>
        {firstOpen && s.path === "list" && tab === "path" && (
          <button className="lx-cta" style={{ color: "#2A2140" }} onClick={() => nav(`/learn/run/${firstOpen.id}`)}>
            <I d={IC.play} fill="#2A2140" size={18} /> Devam et · {shortName(firstOpen)}
          </button>
        )}
      </div>
      <div style={{ flex: "none", position: "relative", padding: "12px 20px 4px" }}>
        <div className="lx-tabs" role="tablist" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))", background: tab === "path" && s.bg !== "plain" ? "rgba(16,19,31,0.55)" : undefined }}>
          {([["path", "Öğrenme yolu"], ["tests", active.length ? "Tekrar 🎯" : "Tekrar"], ["topics", "Konular"]] as const).map(([k, l]) =>
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
        </div>
      </div>
      <div className="lx-scroll" style={{ paddingBottom: 96 }}>
        {tab === "path" && (s.path === "yol"
          ? <PathYol code={code} decks={list} stars={stars} firstOpen={firstOpen?.id} />
          : units.map((u, ui) => <PathList key={ui} code={code} decks={u} stars={stars} firstOpen={firstOpen?.id} />))}
        {tab === "topics" && <div className="lx-pad" style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 12 }}>
          {list.map((d) => <Link key={d.id} to={`/learn/run/${d.id}?mode=all`} className="lx-row">
            <span className="lx-row-ic" style={{ background: "var(--surface2)" }}><I d={IC.book} size={20} /></span>
            <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}><span className="lx-row-t">{shortName(d)}</span><span className="lx-small lx-muted">{unitName(code, d.unit_no)} · tüm kartlar ve sorular</span></span>
          </Link>)}
        </div>}
        {tab === "tests" && <div className="lx-pad" style={{ paddingTop: 12, display: "flex", flexDirection: "column", gap: 12 }}>
          {active.map((lk) => <EksikCard key={lk.id} lk={lk} />)}
          {past.length > 0 && <>
            <span className="lx-over" style={{ marginTop: 4 }}>Daha önce tekrar ettiklerin</span>
            {past.map(({ lk, tp }) => <TopicRow key={tp.id} lk={lk} tp={tp} free />)}
          </>}
          {!active.length && !past.length && <div className="lx-card" style={{ lineHeight: 1.5, textAlign: "center" }}>🎉 Şu an tekrar etmen gereken konu yok.<br /><span className="lx-small lx-muted">Testlerde zorlandığın konular burada toplanır.</span></div>}
        </div>}
      </div>
      <Nav on="study" />
    </>
  );
}

const Stars = ({ n }: { n: number }) => <span className="lx-stars">{[0, 1, 2].map((i) => <span key={i} style={{ color: i < n ? "#FFC857" : "var(--faint)", opacity: i < n ? 1 : 0.5 }}>★</span>)}</span>;

function PathList({ code, decks, stars, firstOpen }: { code: string; decks: Deck[]; stars: Record<string, number>; firstOpen?: string }) {
  const sub = subjectOf(code);
  return (
    <div className="lx-pad" style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 12, position: "relative" }}>
      <span className="lx-over">{unitName(code, decks[0]?.unit_no ?? null)}</span>
      {decks.map((d) => {
        const n = stars[d.id] ?? 0; const now = d.id === firstOpen; const locked = !n && !now;
        return (
          <Link key={d.id} to={`/learn/run/${d.id}`} className={"lx-row" + (now ? " now" : locked ? " locked" : "")} style={{ "--accent": sub.color } as CSSProperties}>
            <span className="lx-row-ic" style={{ background: n ? "var(--good)" : now ? sub.color : "var(--surface2)" }}>
              {n ? <I d={IC.check} size={22} sw={2.6} color="#10131F" /> : now ? <I d={IC.play} fill="#10131F" size={20} /> : <I d={IC.lock} size={18} color="var(--faint)" />}
            </span>
            <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
              <span className="lx-row-t" style={{ color: locked ? "var(--muted)" : undefined }}>{shortName(d)}</span>
              <span className="lx-small" style={{ color: now ? sub.color : "var(--muted)" }}>{now ? "Sıradaki konu" : n ? "Tamamlandı" : "Kilitli"}</span>
            </span>
            {(n > 0 || now) && <Stars n={n} />}
          </Link>
        );
      })}
    </div>
  );
}

const shortName = (d: Deck) => {
  let n = d.name;
  if (d.book && n.startsWith(d.book)) n = n.slice(d.book.length).replace(/^\s*·\s*/, "");
  n = n.replace(/^(Unité|Unit|Kapitel)\s*\d+\s*·\s*/i, "");
  return n || d.name;
};

function Sky({ h }: { h: number }) {
  const dots = useMemo(() => {
    let x = 7; const r = () => { x = (x * 9301 + 49297) % 233280; return x / 233280; };
    return Array.from({ length: Math.round(h / 22) }, () => ({ cx: r() * 360, cy: r() * h, r: 0.6 + r() * 1.4, o: 0.25 + r() * 0.6 }));
  }, [h]);
  return (
    <svg aria-hidden="true" width="100%" height={h} viewBox={`0 0 360 ${h}`} preserveAspectRatio="xMidYMin slice" style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}>
      {dots.map((d, i) => <circle key={i} cx={d.cx} cy={d.cy} r={d.r} fill="#FFFFFF" opacity={d.o} />)}
      <circle cx="318" cy="70" r="26" fill="#8C6BFF" opacity="0.55" />
      <ellipse cx="318" cy="70" rx="42" ry="9" fill="none" stroke="#C9B8FF" strokeOpacity="0.5" strokeWidth="2" transform="rotate(-18 318 70)" />
      <circle cx="34" cy={Math.min(h - 40, 520)} r="14" fill="#46C2B4" opacity="0.35" />
    </svg>
  );
}

function PathYol({ code, decks, stars, firstOpen }: { code: string; decks: Deck[]; stars: Record<string, number>; firstOpen?: string }) {
  const sub = subjectOf(code);
  const nav = useNavigate();
  const W = 320; const NODE_H = 150; const UNIT_H = 58;
  const ZIG = [0, 64, 92, 64, 0, -64, -92, -64];
  type P = { kind: "unit"; y: number; label: string } | { kind: "node"; y: number; x: number; d: Deck };
  const parts: P[] = []; let y = 8; let last: number | null | undefined = undefined; let k = 0;
  for (const d of decks) {
    if (d.unit_no !== last) { parts.push({ kind: "unit", y, label: unitName(code, d.unit_no) }); y += UNIT_H; last = d.unit_no; }
    parts.push({ kind: "node", y, x: W / 2 + ZIG[k % ZIG.length], d }); y += NODE_H; k++;
  }
  const H = y + 16;
  const nodes = parts.filter((p): p is Extract<P, { kind: "node" }> => p.kind === "node").map((p) => ({ x: p.x, y: p.y + 46 }));
  const path = nodes.map((p, i) => (i === 0 ? `M${p.x} ${p.y}` : `C ${nodes[i - 1].x} ${(nodes[i - 1].y + p.y) / 2}, ${p.x} ${(nodes[i - 1].y + p.y) / 2}, ${p.x} ${p.y}`)).join(" ");
  return (
    <div style={{ position: "relative", paddingTop: 8 }}>
      <Sky h={H + 40} />
      <div className="lx-yol" style={{ height: H }}>
        <svg aria-hidden="true" width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}>
          <path d={path} fill="none" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="6" strokeDasharray="1 16" strokeLinecap="round" />
        </svg>
        {parts.map((p, i) => p.kind === "unit"
          ? <span key={"u" + i} className="lx-yol-unit" style={{ top: p.y + 10 }}>{p.label}</span>
          : <YolNode key={p.d.id} d={p.d} n={stars[p.d.id] ?? 0} now={p.d.id === firstOpen} color={sub.color} style={{ left: p.x - 80, top: p.y }} onClick={() => nav(`/learn/run/${p.d.id}`)} />)}
      </div>
    </div>
  );
}

function YolNode({ d, n, now, color, style, onClick }: { d: Deck; n: number; now: boolean; color: string; style: CSSProperties; onClick: () => void }) {
  const goal = /test|teste dich/i.test(d.name);
  return (
    <button className="lx-node" style={style} onClick={onClick} aria-label={d.name}>
      <span style={{ width: 92, height: 92, display: "flex", alignItems: "center", justifyContent: "center", flex: "none", transition: "transform .12s" }}>
        {now ? (
          <span style={{ width: 92, height: 92, borderRadius: 46, background: `conic-gradient(#FFC857 0 ${Math.max(10, n * 33)}%, rgba(255,255,255,0.16) 0 100%)`, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 0 28px ${color}66` }}>
            <span style={{ width: 80, height: 80, borderRadius: 40, background: "#151933", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span style={{ width: 68, height: 68, borderRadius: 34, background: `radial-gradient(circle at 34% 26%, rgba(255,255,255,0.55) 0, rgba(255,255,255,0) 38%), ${color}`, boxShadow: "inset 0 -5px 0 rgba(0,0,0,0.22)", display: "flex", alignItems: "center", justifyContent: "center" }}><I d={IC.play} fill="#FFFFFF" size={28} /></span>
            </span>
          </span>
        ) : n > 0 ? (
          <span style={{ position: "relative", width: 70, height: 70, borderRadius: 35, background: "radial-gradient(circle at 34% 26%, rgba(255,255,255,0.6) 0, rgba(255,255,255,0) 38%), #4CC46C", boxShadow: "0 6px 0 #237A3F, inset 0 -4px 0 rgba(0,0,0,0.15)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <I d={IC.check} size={30} sw={3.2} color="#FFFFFF" />
            <span style={{ position: "absolute", bottom: -10, left: "50%", transform: "translateX(-50%)", padding: "0 6px", borderRadius: 9, background: "#10131F", fontSize: 12, lineHeight: "18px" }}><Stars n={n} /></span>
          </span>
        ) : goal ? (
          <span style={{ width: 62, height: 62, borderRadius: 18, transform: "rotate(45deg)", background: "linear-gradient(135deg, rgba(255,200,87,0.35), rgba(255,200,87,0.1))", border: "2px solid rgba(255,200,87,0.7)", display: "flex", alignItems: "center", justifyContent: "center" }}><span style={{ transform: "rotate(-45deg)", display: "flex" }}><I d={IC.trophy} size={26} color="#FFC857" sw={2.2} /></span></span>
        ) : (
          <span style={{ width: 66, height: 66, borderRadius: 33, background: "rgba(255,255,255,0.10)", border: "2px solid rgba(255,255,255,0.20)", boxShadow: "0 5px 0 rgba(0,0,0,0.25)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center" }}><I d={IC.lock} size={22} color="#C3C9DE" sw={2.2} /></span>
        )}
      </span>
      <span className="lx-node-lbl" style={now ? { background: color, color: "#10131F" } : undefined}>{shortName(d)}</span>
    </button>
  );
}

/* ================= Soru akışı ================= */
function Runner() {
  const { deck: deckId = "" } = useParams();
  const [sp] = useSearchParams();
  const all = sp.get("mode") === "all";
  const fixLock = sp.get("fix");
  const { decks, stars, reloadStars, locks, reloadLocks } = useData();
  const src = useSrc();
  const { s: st } = useS();
  const nav = useNavigate();
  const deck = decks.find((d) => d.id === deckId);
  const started = useRef(Date.now());
  const answers = useRef<{ card?: string; item?: string; correct: boolean; method: string }[]>([]);
  const [saved, setSaved] = useState<"" | "ok" | "err">("");
  const level = Math.min(3, (stars[deckId] ?? 0) + 1);
  const record = (qq: QItem, f: number) => {
    if (TEACHING.has(qq.type)) return;
    answers.current.push({ ...(qq.type === "card" ? { card: qq.id } : { item: qq.id }), correct: f >= 0.999, method: all || fixLock ? "learn" : `path${level}` });
  };
  const code = deck?.subject ?? "fr";
  const sub = subjectOf(code);
  const math = code === "math";
  const [queue, setQueue] = useState<QItem[] | null>(null);
  useEffect(() => {
    Promise.all([src.items([deckId]), code === "fr" || code === "en" ? src.cards([deckId]) : Promise.resolve([] as Card[])]).then(([items, cards]) => {
      if (fixLock) {
        // Eksik konu dersi: kural kartları + hatalı sorular + aynı konudan pratik (en fazla 10 soru)
        const wrong = new Set(locks.find((l) => l.id === fixLock)?.topics.find((t) => t.id === deckId)?.wrong ?? []);
        const teach = (items as Item[]).filter((i) => i.type === "lern" || i.type === "adim").slice(0, 3);
        const qs = (items as Item[]).filter((i) => i.type !== "lern" && i.type !== "adim");
        const wq = qs.filter((i) => wrong.has(i.id));
        const other = qs.filter((i) => !wrong.has(i.id)).sort(() => Math.random() - 0.5);
        const wc = cards.filter((c) => wrong.has(c.id));
        const oc = cards.filter((c) => !wrong.has(c.id)).sort(() => Math.random() - 0.5);
        const cardPick = [...wc, ...oc].slice(0, cards.length ? 10 : 0);
        const qPick = [...wq, ...other].slice(0, Math.max(0, 10 - cardPick.length));
        setQueue([
          ...teach.map((i) => ({ id: i.id, type: i.type, data: i.data })),
          ...cardPick.map((c) => ({ id: c.id, type: "card", data: { fr: c.fr, de: c.de, example: c.example } })),
          ...qPick.map((i) => ({ id: i.id, type: i.type, data: i.data })),
        ]);
        return;
      }
      const lesson = all ? items : buildLesson(items as Item[]);
      const cardQ: QItem[] = cards.slice(0, all ? 9999 : 12).map((c) => ({ id: c.id, type: "card", data: { fr: c.fr, de: c.de, example: c.example } }));
      setQueue([...cardQ, ...lesson.map((i) => ({ id: i.id, type: i.type, data: i.data }))]);
    });
  }, [deckId]);
  const [idx, setIdx] = useState(0);
  const [res, setRes] = useState<Result | null>(null);
  const [results, setResults] = useState<number[]>([]);
  const [open, setOpen] = useState(true);
  const checkRef = useRef<(() => Result) | null>(null);
  const [ready, setReady] = useState(false);
  const [teachOk, setTeachOk] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const q = queue?.[idx];
  useEffect(() => { setRes(null); setReady(false); checkRef.current = null; setOpen(true); setTeachOk(false); scroller.current?.scrollTo(0, 0); const t = setTimeout(() => setTeachOk(true), 1500); return () => clearTimeout(t); }, [idx, queue]);
  const api = useMemo(() => ({
    setCheck: (fn: (() => Result) | null) => { checkRef.current = fn; setReady(!!fn); },
    finish: (r: Result) => {
      const cur = queue?.[idx]; if (cur) record(cur, r.f);
      setResults((x) => [...x, r.f]);
      if (cur && SWIPE.has(cur.type)) setIdx(idx + 1); else setRes(r);
    },
  }), [idx, queue]);
  const back = () => nav(fixLock ? "/learn" : deck ? `/learn/s/${code}` : "/learn");
  if (!queue) return <div className="lx-scroll" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}><span className="lx-muted">Yükleniyor…</span></div>;
  if (!queue.length) return <div className="lx-scroll lx-pad" style={{ paddingTop: 40 }}><p>Bu konuda henüz içerik yok.</p><button className="lx-btn" onClick={back}>Geri</button></div>;
  const total = queue.filter((x) => !TEACHING.has(x.type)).length;
  if (idx >= queue.length) {
    if (!saved && answers.current.length && st.child) {
      setSaved("ok");
      const fpct = answers.current.length ? answers.current.filter((a) => a.correct).length * 100 / answers.current.length : 0;
      src.save({ started: new Date(started.current).toISOString(), seconds: Math.round((Date.now() - started.current) / 1000),
        method: all || fixLock ? "learn" : `path${level}`, deckIds: [deckId], answers: answers.current, source: all || fixLock ? "learn" : "path", subject: code })
        .then((ok) => { if (!ok) setSaved("err"); else reloadStars(); });
      if (fixLock && fpct >= 80) src.lock?.done(deckId).then(() => reloadLocks());
    }
    const sum = results.reduce((a, b) => a + b, 0); const pct = results.length ? Math.round((sum / results.length) * 100) : 0;
    return (
      <div className="lx-scroll lx-pad" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, textAlign: "center", paddingBottom: 40 }}>
        <span style={{ width: 96, height: 96, borderRadius: 48, background: pct >= 80 ? "var(--good)" : "var(--warn)", display: "flex", alignItems: "center", justifyContent: "center" }}><I d={pct >= 80 ? IC.trophy : IC.check} size={44} color="#10131F" sw={2.4} /></span>
        <h1 className="lx-h1">{pct >= 80 ? "Harika!" : "Bitti!"}</h1>
        <p className="lx-muted" style={{ margin: 0 }}>{results.length} sorudan %{pct} doğru{saved === "err" ? " · kaydedilemedi" : fixLock ? (pct >= 80 ? " · 🎯 eksik konu tamam" : " · tamamlamak için %80 gerekir") : pct >= 80 && !all ? " · ⭐ yıldız kazandın" : !all ? " · yıldız için %80 gerekir" : ""}</p>
        <div className="lx-btns" style={{ width: "100%" }}>
          <button className="lx-btn ghost" onClick={() => { setIdx(0); setResults([]); answers.current = []; started.current = Date.now(); setSaved(""); }}>Tekrar</button>
          <button className="lx-btn" onClick={back}>Derse dön</button>
        </div>
      </div>
    );
  }
  const teach = TEACHING.has(q!.type);
  const selfFinish = SELF_FINISH.has(q!.type);
  const title = questionTitle(q!);
  const ref = (q!.data.ref ?? null) as { book?: string; page?: number } | null;
  const sol = String(q!.data.sol ?? "");
  const answered = results.length;
  const doCheck = () => { const fn = checkRef.current; if (!fn) return; const r = fn(); setRes(r); setResults((x) => [...x, r.f]); record(q!, r.f); };
  const nextQ = () => setIdx(idx + 1);
  return (
    <>
      <div className="lx-qtop">
        <button className="lx-round" style={{ background: "transparent", color: "var(--muted)" }} aria-label="Çık" onClick={back}><I d={IC.close} sw={2.4} /></button>
        <div className="lx-progress"><div style={{ width: `${Math.round((idx / queue.length) * 100)}%`, background: sub.color }} /></div>
        <span style={{ flex: "none", fontSize: "0.875em", fontWeight: 800, color: "var(--muted)" }}>{Math.min(answered + (res ? 0 : teach ? 0 : 1), total)} / {total}</span>
      </div>
      <div ref={scroller} className="lx-scroll nonav">
        <div className="lx-q" key={q!.id + ":" + idx}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span className="lx-over" style={{ color: sub.color }}>{TYPE_LABEL[q!.type] ?? q!.type}</span>
            {ref?.page != null && <span className="lx-small" style={{ color: "var(--faint)" }}>{ref.book ? ref.book + " · " : ""}S. {ref.page}</span>}
          </div>
          {title && <h1 className="lx-qtitle">{math ? <MathPara text={title} /> : title}</h1>}
          <Question q={q!} math={math} done={res} api={api} />
          {res && sol && !teach && (
            <div className="lx-explain">
              <button onClick={() => setOpen(!open)} aria-expanded={open}>
                <span style={{ display: "flex", alignItems: "center", gap: 10 }}><I d={IC.bulb} size={22} color="#FFC857" sw={2.2} />Neden böyle?</span>
                <I d={open ? IC.up : IC.down} size={20} color="var(--muted)" sw={2.4} />
              </button>
              {open && <div className="lx-explain-body">{math ? <MathSolution sol={sol} /> : sol}</div>}
            </div>
          )}
        </div>
      </div>
      {!SWIPE.has(q!.type) && !(selfFinish && !res) && <div className={"lx-bottom" + (res ? (res.f >= 0.999 ? " ok" : " no") : "")}>
        {res && (
          <div className="lx-verdict" style={{ color: res.f >= 0.999 ? "var(--good-text)" : "var(--bad-text)" }}>
            <span style={{ width: 32, height: 32, borderRadius: 16, background: res.f >= 0.999 ? "var(--good)" : "var(--bad)", display: "flex", alignItems: "center", justifyContent: "center" }}><I d={res.f >= 0.999 ? IC.check : IC.close} size={18} sw={3} color="#10131F" /></span>
            <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
              <span>{res.f >= 0.999 ? "Doğru! Harika." : res.f > 0 ? "Kısmen doğru" : "Yanlış"}</span>
              {res.f < 0.999 && res.right && <span style={{ fontSize: "0.8em", fontWeight: 700, color: "var(--text)" }}>Doğrusu: {res.right}</span>}
            </span>
          </div>
        )}
        <div className="lx-btns">
          {res ? <button className={"lx-btn " + (res.f >= 0.999 ? "good" : "bad")} onClick={nextQ}>İleri <I d={IC.arrow} size={20} sw={2.6} /></button>
            : teach ? <button className="lx-btn" disabled={!teachOk} onClick={nextQ}>Anladım <I d={IC.arrow} size={20} sw={2.6} /></button>
            : <button className="lx-btn" disabled={!ready} onClick={doCheck}>Kontrol et</button>}
        </div>
      </div>}
    </>
  );
}

/* ================= Ayarlar ================= */
function SettingsScreen() {
  const { s, set, photo, setPhoto } = useS();
  const file = useRef<HTMLInputElement>(null);
  const pickPhoto = (f: File | undefined) => {
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1080 / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      setPhoto(c.toDataURL("image/jpeg", 0.8)); set({ bg: "photo" });
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(f);
  };
  const Seg = <T extends string>({ value, opts, on }: { value: T; opts: [T, string][]; on: (v: T) => void }) => (
    <div className="lx-seg" role="radiogroup" style={{ gridTemplateColumns: `repeat(${opts.length}, minmax(0, 1fr))` }}>
      {opts.map(([v, l]) => <button key={v} role="radio" aria-checked={value === v} className={value === v ? "on" : ""} onClick={() => on(v)}>{l}</button>)}
    </div>
  );
  const Row = ({ label, on, v }: { label: string; on: () => void; v: boolean }) => (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 48 }}>
      <span style={{ fontWeight: 800 }}>{label}</span>
      <button className={"lx-switch" + (v ? " on" : "")} role="switch" aria-checked={v} aria-label={label} onClick={on}><span /></button>
    </div>
  );
  return (
    <>
      <div className="lx-scroll">
        <div className="lx-top"><h1 className="lx-h1">Ayarlar</h1></div>
        <div className="lx-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="lx-card" style={{ display: "flex", flexDirection: "column", gap: 14, borderRadius: 24 }}>
            <span style={{ fontWeight: 800 }}>Tema</span>
            <Seg value={s.theme} opts={[["system", "Sistem"], ["light", "Açık"], ["dark", "Koyu"]]} on={(v) => set({ theme: v })} />
            <span style={{ fontWeight: 800 }}>Öğrenme yolu</span>
            <Seg value={s.path} opts={[["list", "Sade liste"], ["yol", "Yol (oyun gibi)"]]} on={(v) => set({ path: v })} />
            <span style={{ fontWeight: 800 }}>Renk teması</span>
            <div style={{ display: "flex", gap: 12 }}>{ACCENTS.map((c) => <button key={c} className={"lx-swatch" + (s.accent === c ? " on" : "")} style={{ background: c }} aria-label={"Renk " + c} onClick={() => set({ accent: c })} />)}</div>
            <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><span style={{ fontWeight: 800 }}>Arka plan</span><span className="lx-small lx-muted">veya kendi fotoğrafın</span></span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
              {(["plain", "space", "ocean", "forest", "sunset", "candy"] as const).map((k) => <button key={k} className={"lx-bgopt" + (s.bg === k ? " on" : "")} aria-label={BGS[k].name} title={BGS[k].name} style={{ background: k === "plain" ? "var(--bg)" : BGS[k].dark, border: k === "plain" ? "2px solid var(--line)" : 0 }} onClick={() => set({ bg: k })} />)}
              <button className={"lx-bgopt" + (s.bg === "photo" ? " on" : "")} aria-label="Kendi fotoğrafın" style={{ backgroundImage: photo ? `url(${photo})` : undefined, border: photo ? 0 : "2px dashed var(--line)", background: photo ? undefined : "transparent", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--muted)" }} onClick={() => file.current?.click()}>{!photo && <I d={IC.camera} size={22} />}</button>
            </div>
            <input ref={file} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => pickPhoto(e.target.files?.[0])} />
            {photo && <button className="lx-btn ghost" style={{ height: 40, alignSelf: "flex-start" }} onClick={() => { setPhoto(null); if (s.bg === "photo") set({ bg: "space" }); }}>Fotoğrafı kaldır</button>}
          </div>
          <div className="lx-card" style={{ display: "flex", flexDirection: "column", gap: 10, borderRadius: 24 }}>
            <span style={{ display: "flex", justifyContent: "space-between" }}><label htmlFor="lx-fs" style={{ fontWeight: 800 }}>Yazı boyutu</label><span className="lx-small lx-muted">{SCALE_NAMES[s.scale]}</span></span>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span className="lx-muted" style={{ fontWeight: 800, fontSize: 14 }}>A</span>
              <input id="lx-fs" type="range" min={0} max={3} step={1} value={s.scale} onChange={(e) => set({ scale: Number(e.target.value) })} style={{ flex: 1, accentColor: "var(--primary)" }} />
              <span className="lx-muted" style={{ fontWeight: 800, fontSize: 22 }}>A</span>
            </div>
            <span style={{ fontSize: "1.1em" }}>Örnek: Je suis élève.</span>
          </div>
          <div className="lx-card" style={{ display: "flex", flexDirection: "column", borderRadius: 24, paddingTop: 6, paddingBottom: 6 }}>
            <Row label="Ses ve titreşim" v={s.sound} on={() => set({ sound: !s.sound })} />
            <Row label="Animasyonları azalt" v={s.reduce} on={() => set({ reduce: !s.reduce })} />
          </div>
          <p className="lx-small lx-muted" style={{ margin: "0 4px" }}>Parlaklık ayarı telefondaki uygulamada olacak; tarayıcı ekran parlaklığını değiştiremiyor.</p>
        </div>
      </div>
      <Nav on="settings" />
    </>
  );
}
