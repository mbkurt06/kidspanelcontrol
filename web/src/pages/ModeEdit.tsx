import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useFamily } from "../lib/family";
import { errorText, supabase } from "../lib/supabase";
import { type Mode, type ModeAppRule, type SecRule } from "../lib/types";
import { PerChildPick, orbitOptions } from "../components/PerChildPick";
import { Icon } from "../components/Icon";
import { Info } from "../components/Info";
import { TimeField } from "../components/DateTime";

type AppOpt = { package: string; label: string; system?: boolean };

const COLORS = ["#7C5CFF", "#3FA7D6", "#59C3A5", "#6B5CE7", "#FF7A59", "#F2B134", "#E0607E", "#2BB673"];

export default function ModeEdit() {
  const { id } = useParams();
  const fam = useFamily();
  const nav = useNavigate();
  const orig = fam.modes.find((m) => m.id === id);
  const [m, setM] = useState<Mode | undefined>(orig);
  const [apps, setApps] = useState<AppOpt[]>([]);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  const [appRules, setAppRules] = useState<Record<string, ModeAppRule>>({});
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (orig && !m) { setM(orig); setAppRules(rulesOf(orig)); }
  }, [orig, m]);
  useEffect(() => { if (m && !Object.keys(appRules).length) setAppRules(rulesOf(m)); }, [m, appRules]);

  useEffect(() => {
    (async () => {
      const [a] = await Promise.all([
        supabase.from("child_apps").select("package, label, is_system").eq("installed", true),
      ]);
      const seen = new Map<string, AppOpt>();
      // Sistem uygulamaları da listelenir (YouTube, Chrome gibi hazır gelenler); gruba konmamış olanlar kartta süzülür
      for (const r of (a.data ?? []) as (AppOpt & { is_system: boolean })[]) if (!seen.has(r.package)) seen.set(r.package, { package: r.package, label: r.label, system: r.is_system });
      setApps([...seen.values()].sort((x, y) => x.label.localeCompare(y.label, "tr")));
    })();
  }, []);


  if (!m) return <div className="page"><p className="muted">Durum bulunamadı.</p></div>;


  async function save() {
    setErr("");
    // Uygulama kuralları: dokunulduysa ya da hazır olmayan profillerde tablo kaydedilir (eski "izinli gruplar" yerine geçer)
    const writeRules = touched || !m!.builtin || Object.keys(m!.app_rules ?? {}).length > 0;
    const r = { ...appRules };
    if (!r["*"]) r["*"] = { rule: rulesOf(m!)["*"]?.rule ?? "timed" };
    const ruleFields = writeRules ? { app_rules: r, app_caps: {}, others_blocked: r["*"].rule === "blocked" } : {};
    const { error } = await supabase
      .from("modes")
      .update({
        name: m!.name,
        color: m!.color,
        allowed_packages: m!.allowed_packages,
        allowed_groups: m!.allowed_groups,
        budget_minutes: m!.budget_minutes,
        budget_use: m!.budget_use ?? "any",
        budget_within_minutes: m!.budget_use === "within" ? m!.budget_within_minutes ?? 60 : null,
        budget_range_start: m!.budget_use === "range" ? m!.budget_range_start ?? null : null,
        budget_range_end: m!.budget_use === "range" ? m!.budget_range_end ?? null : null,
        app_caps: m!.budget_minutes != null ? m!.app_caps ?? {} : {},
        counts_toward_daily: m!.counts_toward_daily,
        others_blocked: m!.others_blocked,
        extra_time_allowed: m!.grant_mode !== "none",
        grant_mode: m!.grant_mode ?? null,
        grant_within_minutes: m!.grant_mode === "within" ? m!.grant_within_minutes ?? 120 : null,
        warn_minutes: m!.warn_minutes,
        priority: m!.priority,
        kiosk_enabled: !!m!.kiosk_enabled,
        // Hepsi seçiliyse kısıtlama yok ([]); tam kilitte boş = varsayılan ekranlar
        kiosk_screens: m!.kiosk_screens ?? [],
        kiosk_calls: m!.kiosk_calls ?? "emergency",
        kiosk_message: m!.kiosk_message?.trim() || null,
        orbit_profile_id: m!.orbit_profile_id ?? null,
        orbit_by_child: m!.orbit_by_child ?? {},
        ...ruleFields,
      })
      .eq("id", m!.id);
    if (error) return setErr(errorText(error));
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
    fam.reload();
  }


  async function duplicate() {
    const { id: _id, builtin: _b, ...rest } = m!;
    const { data, error } = await supabase
      .from("modes")
      .insert({ ...rest, name: `${m!.name} (kopya)`, priority: Math.max(50, rest.priority) })
      .select("id")
      .single();
    if (error) return setErr(errorText(error));
    await fam.reload();
    setM(undefined);
    nav(`/rules/mode/${data.id}`);
  }

  async function remove() {
    if (!confirm(`"${m!.name}" silinsin mi? Programlardaki zamanları da silinir.`)) return;
    await supabase.from("modes").delete().eq("id", m!.id);
    await fam.reload();
    nav("/rules");
  }

  const b = m.builtin ?? null;
  const BUILTIN_NOTE: Record<string, string> = {
    open: "Hazır profil (silinemez). Başlangıçta her şey açık, süre sayılmaz; aşağıdan istediğin gibi değiştirebilirsin.",
    timed: "Hazır profil (silinemez). Başlangıçta uygulamalar bölümün süre kutusundaki süreden düşer, bitince kapanır. Süre miktarı her bölümün kendi süre kutusunda.",
    blocked: "Hazır profil (silinemez). Başlangıçta sadece seçili uygulamalar açık; diğerleri kapalı.",
    kiosk: "Hazır profil (silinemez). Başlangıçta telefonda sadece Orbit kalır.",
  };
  // Bu profili kullanan gün profili bölümleri ve zaman dilimleri
  const usedIn = [
    ...fam.sections.filter((x) => x.mode_id === m.id).map((x) => ({
      key: x.id, table: "profile_sections" as const, prof: fam.profiles.find((p) => p.id === x.profile_id)?.name ?? "Gün profili", name: x.name,
      start: x.start_time.slice(0, 5), end: x.end_time.slice(0, 5), text: `${x.name} · ${x.start_time.slice(0, 5)}–${x.end_time.slice(0, 5)}`, profId: x.profile_id,
    })),
    ...fam.slots.filter((x) => x.mode_id === m.id).map((x) => ({
      key: x.id, table: "mode_slots" as const, prof: fam.profiles.find((p) => p.id === x.profile_id)?.name ?? "Gün profili", name: "",
      start: x.start_time.slice(0, 5), end: x.end_time.slice(0, 5), text: `${x.start_time.slice(0, 5)}–${x.end_time.slice(0, 5)}`, profId: x.profile_id,
    })),
  ];
  const showKiosk = true;
  const showApps = true;
  const showTime = true;

  return (
    <div className="page">
      <header className="page-head">
        <Link to="/rules" className="icon-btn" aria-label="Geri">
          <Icon name="back" />
        </Link>
        <h1>Kullanım profili</h1>
        <span />
      </header>
      {err && <p className="error">{err}</p>}

      <div className="card">
        <h2>Genel</h2>
        {b && <p className="muted small">{BUILTIN_NOTE[b]}</p>}
        <label className="field">
          <span>Ad</span>
          <input value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} />
        </label>
        <div className="row gap-xs wrap">
          {COLORS.map((c) => (
            <button key={c} className={`swatch ${m.color === c ? "on" : ""}`} style={{ background: c }} onClick={() => setM({ ...m, color: c })} aria-label={c} />
          ))}
        </div>
      </div>

      <div className="card">
        <h2>🧩 Orbit profili <Info>Bu kullanım profili sürerken çocuğun Orbit'inde hangi ekranların açık olacağı (ör. gece Müzik kapalı). Profiller Kurallar → Orbit profilleri'nde. Bölümün de Orbit profili varsa ikisinde de açık olan ekranlar görünür: kapalı kazanır. “Günüm” her zaman açık.</Info></h2>
        <PerChildPick
          label="Orbit profili"
          emptyLabel={m.kiosk_screens?.length ? `Eski seçim (${m.kiosk_screens.length} ekran)` : "Yok (bütün ekranlar)"}
          options={orbitOptions(fam.orbitProfiles)}
          value={m.orbit_profile_id ?? null}
          byChild={m.orbit_by_child ?? {}}
          onChange={(v, by) => setM({ ...m, orbit_profile_id: v, orbit_by_child: by })}
        />
      </div>

      {showKiosk && (
        <div className="card">
          <h2>Tam kilit</h2>
          <label className="check">
            <input type="checkbox" checked={!!m.kiosk_enabled} onChange={(e) => setM({ ...m, kiosk_enabled: e.target.checked })} />
            Telefonda sadece Orbit kalsın (diğer uygulamalar, ayarlar ve bildirimler kapalı)
          </label>
          {m.kiosk_enabled && <>
            <label className="field">
              <span>Aramalar</span>
              <select value={m.kiosk_calls ?? "emergency"} onChange={(e) => setM({ ...m, kiosk_calls: e.target.value as "emergency" | "all" })}>
                <option value="emergency">Sadece acil arama</option>
                <option value="all">Aramalar açık</option>
              </select>
            </label>
            <label className="field">
              <span>Çocuğa gösterilecek mesaj</span>
              <input value={m.kiosk_message ?? ""} placeholder="Boş = varsayılan mesaj" onChange={(e) => setM({ ...m, kiosk_message: e.target.value })} />
            </label>
          </>}
        </div>
      )}

      {showTime && (
        <div className="card">
          <h2>🕘 Kullanıldığı yerler <Info>Bu profilin hangi gün profillerinde ve saatlerde geçerli olduğu. Saati değiştirmek için satıra dokun: gün profiline gider.</Info></h2>
          {usedIn.length === 0 && <p className="muted small">Henüz hiçbir saatte kullanılmıyor. Kurallar → gün profilinde bir bölümün türünü “{m.name || "bu profil"}” yap.</p>}
          {usedIn.map((u) => (
            <Link key={u.key} to={`/rules/profile/${u.profId}`} className="row between used-in-row">
              <span><b>{u.prof}</b> · {u.text}</span>
              <Icon name="chevron" size={16} />
            </Link>
          ))}
        </div>
      )}

      {showTime && (
        <div className="card">
          <h2>⏱ Profilin kendi süresi <Info>Profil başlayınca çocuğa bu profile özel süre gelir (ör. 10 dk). Görevden kazandığı ya da senin verdiğin normal süreyi de aynı saatte kullanabilir: önce profilin süresi düşer, bitince normal süreye geçer. “Yok” seçilirse sadece normal süre kullanılır. Kalan süre ana ekranda sol halkada görünür.</Info></h2>
          {(() => {
            const kind = m.budget_minutes != null ? "own" : m.counts_toward_daily ? "none" : "unl";
            return (
              <div className="stack-s">
                <label className="check"><input type="radio" checked={kind === "none"} onChange={() => setM({ ...m, budget_minutes: null, counts_toward_daily: true })} /> Yok: çocuk normal süresini kullanır (görev / elle verilen)</label>
                <label className="check"><input type="radio" checked={kind === "own"} onChange={() => setM({ ...m, budget_minutes: m.budget_minutes ?? 10, counts_toward_daily: false })} /> Var: bu profile özel süre</label>
                <label className="check"><input type="radio" checked={kind === "unl"} onChange={() => setM({ ...m, budget_minutes: null, counts_toward_daily: false })} /> Sınırsız: profil boyunca istediği kadar</label>
              </div>
            );
          })()}
          {m.budget_minutes != null && (<>
            <label className="field">
              <span>Süre (dk)</span>
              <input type="number" min={1} value={m.budget_minutes} onChange={(e) => setM({ ...m, budget_minutes: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <span className="pop-label">NE ZAMAN KULLANILABİLİR</span>
            <label className="check"><input type="radio" checked={(m.budget_use ?? "any") === "any"} onChange={() => setM({ ...m, budget_use: "any" })} /> Profil boyunca, istediği zaman (kullandıkça düşer)</label>
            <label className="check"><input type="radio" checked={m.budget_use === "within"} onChange={() => setM({ ...m, budget_use: "within", budget_within_minutes: m.budget_within_minutes ?? 60 })} /> İlk açtıktan sonra … içinde</label>
            {m.budget_use === "within" && (
              <div className="row gap-xs wrap" style={{ alignItems: "center", paddingLeft: 28 }}>
                {[60, 120, 180].map((x) => <button key={x} type="button" className={`chip-btn ${m.budget_within_minutes === x ? "on" : ""}`} onClick={() => setM({ ...m, budget_within_minutes: x })}>{x / 60} sa</button>)}
                <input className="mini" type="number" min={1} value={m.budget_within_minutes ?? 60} onChange={(e) => setM({ ...m, budget_within_minutes: Math.max(1, Number(e.target.value) || 1) })} aria-label="dk" />
                <span className="muted tiny">dk</span>
              </div>
            )}
            <label className="check"><input type="radio" checked={m.budget_use === "range"} onChange={() => setM({ ...m, budget_use: "range", budget_range_start: m.budget_range_start ?? "07:00", budget_range_end: m.budget_range_end ?? "08:00" })} /> Sadece şu saatler arasında</label>
            {m.budget_use === "range" && (
              <div className="row gap-s wrap" style={{ alignItems: "center", paddingLeft: 28 }}>
                <TimeField value={(m.budget_range_start ?? "07:00").slice(0, 5)} onChange={(v) => setM({ ...m, budget_range_start: v })} label="Başlangıç" />
                <span className="small muted">–</span>
                <TimeField value={(m.budget_range_end ?? "08:00").slice(0, 5)} onChange={(v) => setM({ ...m, budget_range_end: v })} label="Bitiş" />
              </div>
            )}
            <label className="check"><input type="radio" checked={m.budget_use === "clock"} onChange={() => setM({ ...m, budget_use: "clock" })} /> Saat gibi: ilk açınca durmadan akar</label>
            <label className="check">
              <input type="checkbox" checked={m.counts_toward_daily} onChange={(e) => setM({ ...m, counts_toward_daily: e.target.checked })} />
              Kullanılan süre günlük süreden de düşsün
            </label>
          </>)}
          {b === "timed" && <p className="muted small">Ne kadar süre olacağı, bu profili kullanan her bölümün kendi süre kutusunda yazılır (0 = süre yok, boş = sınırsız).</p>}
          <label className="field">
            <span>Bitmeden önce uyarı (dk, virgülle)</span>
            <input
              value={m.warn_minutes.join(", ")}
              onChange={(e) => setM({ ...m, warn_minutes: e.target.value.split(",").map((x) => Number(x.trim())).filter((x) => x > 0) })}
            />
          </label>
        </div>
      )}

      {showApps && (
        <AppRulesCard m={m} rules={appRules} apps={apps} q={q} setQ={setQ} onChange={(r) => { setAppRules(r); setTouched(true); }} />
      )}

      {(
        <div className="card">
          <h2>Diğer</h2>
          <label className="field">
            <span>Öncelik (çakışmada büyük kazanır)</span>
            <input type="number" value={m.priority} onChange={(e) => setM({ ...m, priority: Number(e.target.value) })} />
          </label>
        </div>
      )}

      <button className="btn primary wide" onClick={save}>
        {saved ? "Kaydedildi" : "Kaydet"}
      </button>
      <div className="row gap-s">
        <button className="btn ghost" onClick={duplicate}>
          Kopyasını oluştur
        </button>
        {b == null && (
          <button className="btn ghost danger-text" onClick={remove}>
            Profili sil
          </button>
        )}
      </div>
    </div>
  );
}

const RULE_LABEL: Record<SecRule, string> = { open: "Serbest", timed: "Süreli", blocked: "Kilitli" };

/** Eski ayarlardan (izinli gruplar / uygulamalar) kural tablosu */
function rulesOf(m: Mode): Record<string, ModeAppRule> {
  if (m.app_rules && Object.keys(m.app_rules).length) return { ...m.app_rules };
  const star: SecRule = m.kiosk_enabled || m.others_blocked ? "blocked"
    : m.builtin === "open" ? "open" : m.builtin === "timed" ? "timed"
    : m.allowed_groups.includes("timed") || m.counts_toward_daily || m.budget_minutes != null ? "timed" : "open";
  const r: Record<string, ModeAppRule> = { "*": { rule: star } };
  for (const p of m.allowed_packages) r[p] = { rule: m.others_blocked && m.budget_minutes == null ? "open" : "timed", max: m.app_caps?.[p] ?? null };
  return r;
}

function AppRulesCard({ m, rules, apps, q, setQ, onChange }: {
  m: Mode; rules: Record<string, ModeAppRule>; apps: AppOpt[]; q: string; setQ: (v: string) => void;
  onChange: (r: Record<string, ModeAppRule>) => void;
}) {
  const fam = useFamily();
  const [adding, setAdding] = useState(false);
  const pkgKeys = Object.keys(rules).filter((k) => k !== "*" && !k.startsWith("grp:"));
  const groupOf = (pkg: string) => fam.members[pkg];
  const name = (k: string) => k === "*" ? "Diğer uygulamalar" : k.startsWith("grp:") ? fam.groups.find((g) => `grp:${g.id}` === k)?.name ?? "Grup" : apps.find((a) => a.package === k)?.label ?? k;
  const set = (k: string, v: ModeAppRule | null) => { const n = { ...rules }; if (v) n[k] = v; else delete n[k]; onChange(n); };
  const shown = useMemo(() => apps.filter((a) => !rules[a.package] && (!a.system || !!groupOf(a.package)) && (!q || a.label.toLowerCase().includes(q.toLowerCase()))).slice(0, 40),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apps, q, rules, fam.members]);
  const grpName = (pkg: string) => fam.groups.find((g) => g.id === groupOf(pkg))?.name;
  const row = (k: string, indent = false) => {
    const r = rules[k];
    return (
      <div key={k} className={`mode-rule-row ${indent ? "indent" : ""}`}>
        <span className={k === "*" ? "small" : "small"}>{indent ? "↳ " : ""}{k === "*" ? <i>{name(k)}</i> : name(k)}</span>
        <span className="row gap-xs" style={{ alignItems: "center" }}>
          <select value={r?.rule ?? ""} onChange={(e) => set(k, e.target.value ? { rule: e.target.value as SecRule, max: e.target.value === "timed" ? r?.max ?? null : null } : null)}>
            {k !== "*" && <option value="">— {k.startsWith("grp:") ? "diğerleri gibi" : "grubu gibi"}</option>}
            {(["open", "timed", "blocked"] as SecRule[]).map((x) => <option key={x} value={x}>{RULE_LABEL[x]}</option>)}
          </select>
          {r?.rule === "timed" && (
            <>
              <span className="muted tiny">en fazla</span>
              <input className="mini" type="number" min={0} value={r.max ?? ""} placeholder="—" aria-label="en fazla dk"
                onChange={(e) => set(k, { rule: "timed", max: Number(e.target.value) > 0 ? Number(e.target.value) : null })} />
              <span className="muted tiny">dk</span>
            </>
          )}
          {indent && <button className="icon-btn" aria-label="Kaldır" onClick={() => set(k, null)}>✕</button>}
        </span>
      </div>
    );
  };
  return (
    <div className="card">
      <h2>📱 Uygulamalar <Info>Bu profil sürerken her grubun ya da uygulamanın nasıl çalışacağı. Serbest: açık, süreden düşmez. Süreli: açık, süreden düşer (önce profilin kendi süresi varsa o, sonra normal süre); “en fazla” yazarsan bu profil sürerken o grup / uygulama en fazla o kadar kullanılır. Kilitli: kapalı. Grubun altına eklenen uygulama grubun kuralı yerine kendi kuralını kullanır. Uygulama sayfasındaki “Her zaman açık” ve “Kilitliyken açık” ayarları bunların önüne geçer.</Info></h2>
      {m.kiosk_enabled && <p className="muted small">Tam kilit açık: telefonda sadece Orbit (ve “Kilitliyken açık” uygulamalar) kalır; bu tablo tam kilit kapalıyken geçerli.</p>}
      <div className="mode-rules">
        {fam.groups.map((g) => (
          <div key={g.id}>
            {row(`grp:${g.id}`)}
            {pkgKeys.filter((p) => groupOf(p) === g.id).map((p) => row(p, true))}
          </div>
        ))}
        {pkgKeys.filter((p) => !groupOf(p) || !fam.groups.some((g) => g.id === groupOf(p))).map((p) => row(p, true))}
        {row("*")}
      </div>
      {!adding ? (
        <button className="link-btn small" onClick={() => setAdding(true)}>＋ Uygulama ekle (istisna)</button>
      ) : (
        <div className="stack-s">
          <input className="search" placeholder="Uygulama ara" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          <div className="app-pick">
            {shown.map((a) => (
              <button key={a.package} className="chip small" onClick={() => { set(a.package, { rule: "timed", max: null }); setQ(""); setAdding(false); }}>+ {a.label}{grpName(a.package) ? <span className="muted"> · {grpName(a.package)}</span> : null}</button>
            ))}
            {!apps.length && <p className="muted small">Telefon eşleşince uygulamalar burada görünür.</p>}
          </div>
          <button className="link-btn tiny" onClick={() => setAdding(false)}>Vazgeç</button>
        </div>
      )}
    </div>
  );
}
