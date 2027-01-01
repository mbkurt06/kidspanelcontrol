import { useEffect, useMemo, useRef, useState } from "react";
import { MathPara, MathText } from "../components/MathText";
import type { D } from "./data";
import { gradeText, mathEqual, norm, shuffle, textEqual } from "./check";

export type Result = { f: number; right?: string; near?: string; given?: string };
export type QItem = { id: string; type: string; data: D };
export type QApi = {
  /** Kontrol düğmesine basılınca çalışacak işlev (null = henüz cevap yok) */
  setCheck: (fn: (() => Result) | null) => void;
  /** Soru kendi kendine bitti (doğru/yanlış düğmeleri, kart çevirme) */
  finish: (r: Result) => void;
};
type P = { q: QItem; math: boolean; done: Result | null; api: QApi };

const S = (v: unknown) => (v == null ? "" : String(v));
const A = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const T = ({ t, math }: { t: string; math: boolean }) => (math ? <MathPara text={t} /> : <>{t}</>);

/** Bu türler kontrol düğmesi kullanmaz */
export const SELF_FINISH = new Set(["rf", "frei", "open", "writing"]);
export const TEACHING = new Set(["lern", "adim"]);

export const TYPE_LABEL: Record<string, string> = {
  lern: "Kural", adim: "Örnek – adım adım", begriff: "Kavram kartı", card: "Kelime", wahl: "Çoktan seçmeli", mc: "Çoktan seçmeli",
  multi: "Birden fazla doğru", rf: "Doğru mu, yanlış mı?", luecke: "Boşluk doldur", reihe: "Sırala", gruppe: "Grupla", beschrift: "Şekli etiketle",
  frei: "Kendi cümlelerinle", open: "Çöz ve karşılaştır", writing: "Yazma", num: "Hesapla", term: "Terim", rechnen: "Hesapla", error: "Hatayı bul",
  conj: "Fiil çekimi", adjagree: "Sıfat uyumu", adjtable: "Sıfat tablosu", order: "Cümle kur", reading: "Okuma",
};

function Img({ d, marks }: { d: D; marks?: { x: number; y: number }[] }) {
  const src = S(d.img);
  if (!src) return null;
  return (
    <div style={{ position: "relative" }}>
      <img className="lx-img" src={src} alt="" />
      {(marks ?? []).map((m, k) => <span key={k} className="lx-mark" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }}>{k + 1}</span>)}
    </div>
  );
}

export function Question(p: P) {
  const expr = S(p.q.data.expr);
  if (expr && !TEACHING.has(p.q.type)) return (
    <>
      <div style={{ display: "flex", justifyContent: "center", fontSize: "1.6em", fontWeight: 800, padding: "4px 0 6px" }}><MathText text={expr} /></div>
      <QuestionBody {...p} />
    </>
  );
  return <QuestionBody {...p} />;
}

function QuestionBody(p: P) {
  const t = p.q.type;
  switch (t) {
    case "lern": return <Lern {...p} />;
    case "adim": return <Adim {...p} />;
    case "begriff": case "card": return <Flip {...p} />;
    case "wahl": case "mc": return <Choice {...p} />;
    case "multi": return <Multi {...p} />;
    case "rf": return <TrueFalse {...p} />;
    case "luecke": return <Gaps {...p} />;
    case "reihe": return <Order {...p} kind="reihe" />;
    case "order": return <Order {...p} kind="order" />;
    case "gruppe": return <Groups {...p} />;
    case "beschrift": return <Label {...p} />;
    case "num": case "term": case "rechnen": return <Calc {...p} />;
    case "error": return <ErrorLine {...p} />;
    case "conj": case "adjagree": return <Blank {...p} />;
    case "adjtable": return <AdjTable {...p} />;
    case "reading": return <Reading {...p} />;
    case "vwrite": return <VWrite {...p} />;
    default: return <Free {...p} />;
  }
}

/* ---------- öğretici kartlar ---------- */
function Lern({ q, math }: P) {
  const d = q.data;
  const lines = S(d.text).split("\n").filter(Boolean);
  const bullets = lines.filter((l) => l.startsWith("- "));
  const plain = lines.filter((l) => !l.startsWith("- "));
  return (
    <div className="lx-lern">
      <h2 className="lx-h2" style={{ fontSize: "1.25em" }}>{S(d.title)}</h2>
      {plain.map((l, i) => <div key={"p" + i} style={{ lineHeight: 1.5 }}><T t={l} math={math} /></div>)}
      {bullets.length > 0 && <ul>{bullets.map((l, i) => <li key={i}><T t={l.slice(2)} math={math} /></li>)}</ul>}
      {A(d.math).length > 0 && <div className="lx-card" style={{ background: "var(--surface2)" }}>{A(d.math).map((m, i) => <div key={i}><MathText text={S(m)} /></div>)}</div>}
      <Img d={d} />
      {A(d.terms).length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{A(d.terms).map((x, i) => <span key={i} className="lx-term">{S(x)}</span>)}</div>}
      {S(d.tip) && <div className="lx-tip">💡 {S(d.tip)}</div>}
    </div>
  );
}

function Adim({ q, math }: P) {
  const d = q.data;
  const steps = A(d.steps) as { t?: string; m?: string }[];
  const [n, setN] = useState(1);
  return (
    <div className="lx-lern">
      <h2 className="lx-h2" style={{ fontSize: "1.15em", whiteSpace: "pre-line" }}><T t={S(d.q)} math={math} /></h2>
      <Img d={d} />
      {steps.slice(0, n).map((s, i) => (
        <div key={i} style={{ display: "flex", gap: 12 }}>
          <span style={{ flex: "none", width: 28, height: 28, borderRadius: 14, background: "var(--primary-c)", color: "var(--on-primary-c)", fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>{i + 1}</span>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, lineHeight: 1.45 }}>
            <span>{S(s.t)}</span>
            {s.m && <span style={{ fontWeight: 700 }}><MathText text={S(s.m)} /></span>}
          </div>
        </div>
      ))}
      {n < steps.length
        ? <button className="lx-btn ghost" style={{ alignSelf: "flex-start", height: 44 }} onClick={() => setN(n + 1)}>Sonraki adım ({n}/{steps.length})</button>
        : S(d.answer) && <div className="lx-tip">Sonuç: <b><MathText text={S(d.answer)} /></b></div>}
    </div>
  );
}

/* ---------- kart çevirme: dokun = çevir, sağa = biliyorum, sola = bilmiyorum ---------- */
export const SWIPE = new Set(["begriff", "card"]);
function Flip({ q, api }: P) {
  const d = q.data;
  const card = q.type === "card";
  const front = card ? S(d.de) : S(d.def);
  const back = card ? S(d.fr) : S(d.term);
  const ex = card ? S(d.example) : S(d.ex);
  const [flip, setFlip] = useState(false);
  const [dx, setDx] = useState(0);
  const [drag, setDrag] = useState(false);
  const [out, setOut] = useState(0);
  const st = useRef<{ x: number; moved: boolean } | null>(null);
  const decide = (known: boolean) => {
    if (out) return;
    setOut(known ? 1 : -1);
    setTimeout(() => api.finish({ f: known ? 1 : 0, right: back, given: known ? "biliyordu" : "bilmiyordu" }), 260);
  };
  const x = out ? out * 640 : dx;
  const yes = Math.max(0, Math.min(1, x / 110));
  const no = Math.max(0, Math.min(1, -x / 110));
  const size = (t: string) => (t.length > 110 ? "1em" : t.length > 60 ? "1.15em" : t.length > 28 ? "1.4em" : "2.1em");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22, paddingTop: 4 }}>
      <div className="lx-deck">
        <div className="lx-deck-under two" />
        <div className="lx-deck-under" />
        <div
          className="lx-drag"
          style={{ transform: `translateX(${x}px) rotate(${x / 18}deg)`, transition: drag ? "none" : "transform .28s ease" }}
          onPointerDown={(e) => { if (out) return; e.currentTarget.setPointerCapture(e.pointerId); st.current = { x: e.clientX, moved: false }; setDrag(true); }}
          onPointerMove={(e) => { const s0 = st.current; if (!s0) return; const v = e.clientX - s0.x; if (Math.abs(v) > 6) s0.moved = true; setDx(v); }}
          onPointerUp={() => { const s0 = st.current; st.current = null; setDrag(false); if (!s0) return; if (!s0.moved) { setFlip((f) => !f); setDx(0); return; } if (Math.abs(dx) > 110) decide(dx > 0); else setDx(0); }}
          onPointerCancel={() => { st.current = null; setDrag(false); setDx(0); }}
        >
          <div className="lx-fcard" style={{ transform: `rotateY(${flip ? 180 : 0}deg)` }}>
            <div className="lx-face front">
              <span className="lx-face-tag">{card ? "🇩🇪 Almanca" : "📘 Tanım"}</span>
              <div className="lx-face-body"><span style={{ fontSize: size(front), fontWeight: 900, lineHeight: 1.25 }}>{front}</span></div>
              <span className="lx-face-hint">↻ Çevirmek için dokun</span>
            </div>
            <div className="lx-face back">
              <span className="lx-face-tag">{card ? "🇫🇷 Fransızca" : "💡 Kavram"}</span>
              <div className="lx-face-body">
                <span style={{ fontSize: size(back), fontWeight: 900, lineHeight: 1.2 }}>{back}</span>
                {ex && <span style={{ fontSize: "0.95em", fontWeight: 700, opacity: 0.92, lineHeight: 1.4 }}>{ex}</span>}
              </div>
              <span className="lx-face-hint">Biliyor muydun?</span>
            </div>
          </div>
          <span className="lx-stamp yes" style={{ opacity: yes }}>BİLİYORUM</span>
          <span className="lx-stamp no" style={{ opacity: no }}>BİLMİYORUM</span>
        </div>
      </div>
      <div className="lx-swipe-btns">
        <button className="lx-swipe-btn no" aria-label="Bilmiyorum" onClick={() => decide(false)}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <button className="lx-swipe-btn flip" aria-label="Kartı çevir" onClick={() => setFlip((f) => !f)}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12a8 8 0 0 1 14-5.3M20 4v4h-4M20 12a8 8 0 0 1-14 5.3M4 20v-4h4" /></svg>
        </button>
        <button className="lx-swipe-btn yes" aria-label="Biliyorum" onClick={() => decide(true)}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>
        </button>
      </div>
      <span className="lx-small lx-muted" style={{ textAlign: "center" }}>← Bilmiyorum · Biliyorum →</span>
    </div>
  );
}

/* ---------- seçmeli ---------- */
function Choice({ q, math, done, api }: P) {
  const d = q.data;
  const opts = A(d.options).map(S);
  const order = useMemo(() => shuffle(opts.map((_, i) => i)), [q.id]);
  const why = A(d.why).map(S);
  const ans = Number(d.answer);
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => { api.setCheck(sel === null ? null : () => ({ f: sel === ans ? 1 : 0, right: opts[ans], given: opts[sel] })); }, [sel]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <Img d={d} />
      {order.map((i) => {
        const cls = done ? (i === ans ? "ok" : i === sel ? "no" : "") : i === sel ? "sel" : "";
        return (
          <button key={i} className={"lx-opt " + cls} disabled={!!done} onClick={() => setSel(i)}>
            <span style={{ flex: 1 }}>
              <T t={opts[i]} math={math} />
              {done && why[i] && <span className="lx-opt-note">{why[i]}</span>}
            </span>
            {done && i === ans && <span style={{ color: "var(--good)", fontWeight: 800 }}>✓</span>}
            {done && i === sel && i !== ans && <span style={{ color: "var(--bad)", fontWeight: 800 }}>✗</span>}
          </button>
        );
      })}
    </div>
  );
}

function Multi({ q, math, done, api }: P) {
  const d = q.data;
  const opts = A(d.options).map(S);
  const ans = new Set(A(d.answer).map(Number));
  const order = useMemo(() => shuffle(opts.map((_, i) => i)), [q.id]);
  const [sel, setSel] = useState<Set<number>>(new Set());
  useEffect(() => {
    api.setCheck(sel.size === 0 ? null : () => {
      let ok = 0; opts.forEach((_, i) => { if (sel.has(i) === ans.has(i)) ok++; });
      return { f: ok === opts.length ? 1 : ok / opts.length > 0.5 ? 0.5 : 0, right: [...ans].map((i) => opts[i]).join(" · "), given: [...sel].map((i) => opts[i]).join(" · ") };
    });
  }, [sel]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <span className="lx-small lx-muted">Birden fazla doğru olabilir.</span>
      {order.map((i) => {
        const on = sel.has(i);
        const cls = done ? (ans.has(i) ? "ok" : on ? "no" : "") : on ? "sel" : "";
        return <button key={i} className={"lx-opt " + cls} disabled={!!done} onClick={() => { const n = new Set(sel); on ? n.delete(i) : n.add(i); setSel(n); }}>
          <span style={{ width: 22, height: 22, borderRadius: 6, border: "2px solid var(--muted)", flex: "none", background: on ? "var(--primary)" : "transparent" }} />
          <span style={{ flex: 1 }}><T t={opts[i]} math={math} /></span>
        </button>;
      })}
    </div>
  );
}

function TrueFalse({ q, done, api }: P) {
  const ans = q.data.answer === true;
  const [sel, setSel] = useState<boolean | null>(null);
  const pick = (v: boolean) => { setSel(v); api.finish({ f: v === ans ? 1 : 0, right: ans ? "Richtig" : "Falsch", given: v ? "Richtig" : "Falsch" }); };
  const cls = (v: boolean) => (done ? (v === ans ? "ok" : v === sel ? "no" : "") : "");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="lx-card" style={{ fontSize: "1.15em", fontWeight: 700, lineHeight: 1.45 }}>{S(q.data.s)}</div>
      <div className="lx-btns">
        <button className={"lx-opt " + cls(true)} style={{ justifyContent: "center" }} disabled={!!done} onClick={() => pick(true)}>✓ Richtig</button>
        <button className={"lx-opt " + cls(false)} style={{ justifyContent: "center" }} disabled={!!done} onClick={() => pick(false)}>✗ Falsch</button>
      </div>
    </div>
  );
}

/* ---------- boşluk doldurma ---------- */
function Gaps({ q, done, api }: P) {
  const d = q.data;
  const text = S(d.text);
  const parts = text.split(/(\[\[[^\]]*\]\])/);
  const gaps = parts.filter((x) => x.startsWith("[[")).map((x) => x.slice(2, -2).split("|"));
  const bank = useMemo(() => shuffle([...new Set([...gaps.map((g) => g[0]), ...A(d.bank).map(S)])]), [q.id]);
  const [fill, setFill] = useState<(string | null)[]>(gaps.map(() => null));
  useEffect(() => {
    api.setCheck(fill.some((x) => x === null) ? null : () => {
      const ok = fill.filter((x, i) => gaps[i].some((g) => norm(g) === norm(x ?? ""))).length;
      return { f: ok / gaps.length, right: gaps.map((g) => g[0]).join(" · "), given: fill.join(" · ") };
    });
  }, [fill]);
  const put = (w: string) => { const i = fill.indexOf(null); if (i < 0) return; const n = fill.slice(); n[i] = w; setFill(n); };
  let gi = -1;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="lx-card" style={{ lineHeight: 2.2, fontSize: "1.05em" }}>
        {parts.map((x, k) => {
          if (!x.startsWith("[[")) return <span key={k}>{x}</span>;
          gi++; const i = gi; const v = fill[i];
          const ok = done ? gaps[i].some((g) => norm(g) === norm(v ?? "")) : null;
          return <button key={k} disabled={!!done} onClick={() => { const n = fill.slice(); n[i] = null; setFill(n); }}
            style={{ minWidth: 72, height: 36, margin: "0 4px", padding: "0 10px", borderRadius: 10, border: "2px " + (v ? "solid" : "dashed") + " " + (ok === null ? "var(--line)" : ok ? "var(--good)" : "var(--bad)"), background: v ? "var(--surface2)" : "transparent", fontWeight: 800, fontSize: "0.95em" }}>{v ?? " "}</button>;
        })}
      </div>
      {!done && <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {bank.map((w, k) => fill.includes(w) ? <span key={k} className="lx-tok ghost">{w}</span> : <button key={k} className="lx-tok" onClick={() => put(w)}>{w}</button>)}
      </div>}
    </div>
  );
}

/* ---------- sıralama / cümle kurma ---------- */
function Order({ q, done, api, kind }: P & { kind: "reihe" | "order" }) {
  const d = q.data;
  const target = kind === "reihe" ? A(d.items).map(S) : A(d.chunks).map(S);
  const pool = useMemo(() => shuffle([...target, ...(kind === "order" ? A(d.extra).map(S) : [])].map((t, i) => ({ t, i }))), [q.id]);
  const [seq, setSeq] = useState<number[]>([]);
  useEffect(() => {
    api.setCheck(seq.length < target.length ? null : () => {
      const got = seq.map((i) => pool.find((p) => p.i === i)!.t);
      const ok = kind === "order" ? norm(got.join(" ")) === norm(target.join(" ")) : got.every((g, k) => g === target[k]);
      return { f: ok ? 1 : 0, right: kind === "order" ? S(d.answer) || target.join(" ") : target.join(" → "), given: got.join(kind === "order" ? " " : " → ") };
    });
  }, [seq]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {kind === "order" && <div className="lx-card" style={{ fontWeight: 700 }}>{S(d.de)}</div>}
      <div className="lx-drop" style={done ? { borderStyle: "solid", borderColor: done.f >= 1 ? "var(--good)" : "var(--bad)" } : undefined}>
        {seq.map((i, k) => <button key={k} className="lx-tok" disabled={!!done} style={{ background: "var(--primary-c)" }} onClick={() => setSeq(seq.filter((x) => x !== i))}>{kind === "reihe" ? `${k + 1}. ` : ""}{pool.find((p) => p.i === i)!.t}</button>)}
        {seq.length === 0 && <span className="lx-muted lx-small" style={{ alignSelf: "center" }}>{kind === "reihe" ? "Doğru sırayla dokun" : "Kelimelere dokunarak cümleyi kur"}</span>}
      </div>
      {!done && <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {pool.map((p) => seq.includes(p.i) ? <span key={p.i} className="lx-tok ghost">{p.t}</span> : <button key={p.i} className="lx-tok" onClick={() => setSeq([...seq, p.i])}>{p.t}</button>)}
      </div>}
    </div>
  );
}

/* ---------- gruplama ---------- */
function Groups({ q, done, api }: P) {
  const d = q.data;
  const groups = A(d.groups).map(S);
  const items = useMemo(() => shuffle(A(d.items) as { g: number; t: string }[]), [q.id]);
  const [pick, setPick] = useState<Record<number, number>>({});
  useEffect(() => {
    api.setCheck(Object.keys(pick).length < items.length ? null : () => {
      const ok = items.filter((it, k) => pick[k] === it.g).length;
      return { f: ok / items.length, right: items.map((it) => `${it.t} → ${groups[it.g]}`).join(" · "), given: items.map((it, k) => `${it.t} → ${groups[pick[k]] ?? "?"}`).join(" · ") };
    });
  }, [pick]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {items.map((it, k) => (
        <div key={k} className="lx-card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8, border: done ? "2px solid " + (pick[k] === it.g ? "var(--good)" : "var(--bad)") : undefined }}>
          <span style={{ fontWeight: 800 }}>{it.t}{done && pick[k] !== it.g && <span className="lx-muted lx-small"> → {groups[it.g]}</span>}</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {groups.map((g, gi) => <button key={gi} disabled={!!done} onClick={() => setPick({ ...pick, [k]: gi })}
              style={{ height: 36, padding: "0 12px", borderRadius: 12, border: 0, fontWeight: 700, fontSize: "0.85em", background: pick[k] === gi ? "var(--primary)" : "var(--surface2)", color: pick[k] === gi ? "#0E1430" : "var(--text)" }}>{g}</button>)}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- şekil etiketleme ---------- */
function Label({ q, done, api }: P) {
  const d = q.data;
  const marks = A(d.marks) as { a: string; x: number; y: number }[];
  const opts = useMemo(() => shuffle([...marks.map((m) => m.a), ...A(d.extra).map(S)]), [q.id]);
  const [sel, setSel] = useState<Record<number, string>>({});
  useEffect(() => {
    api.setCheck(Object.keys(sel).length < marks.length ? null : () => ({ f: marks.filter((m, k) => sel[k] === m.a).length / marks.length, right: marks.map((m, k) => `${k + 1}: ${m.a}`).join(" · "), given: marks.map((_, k) => `${k + 1}: ${sel[k] ?? "?"}`).join(" · ") }));
  }, [sel]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Img d={d} marks={marks} />
      {marks.map((m, k) => (
        <label key={k} style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="lx-mark" style={{ position: "static", transform: "none", flex: "none" }}>{k + 1}</span>
          <select className="lx-input" style={{ height: 48, fontSize: "1em", borderColor: done ? (sel[k] === m.a ? "var(--good)" : "var(--bad)") : undefined }} disabled={!!done} value={sel[k] ?? ""} onChange={(e) => setSel({ ...sel, [k]: e.target.value })}>
            <option value="" disabled>Seç…</option>
            {opts.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
      ))}
    </div>
  );
}

/* ---------- hesaplama ---------- */
function Calc({ q, math, done, api }: P) {
  const d = q.data;
  const [v, setV] = useState("");
  const inp = useRef<HTMLInputElement>(null);
  const kbar = useRef<HTMLDivElement>(null);
  // Klavye açılınca tuş sırası da görünür alana kaysın (yazma yeri gibi)
  const showKeys = () => { for (const ms of [120, 350, 700]) setTimeout(() => kbar.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), ms); };
  useEffect(() => {
    const vv = window.visualViewport; if (!vv) return;
    const on = () => { if (document.activeElement === inp.current) showKeys(); };
    vv.addEventListener("resize", on); return () => vv.removeEventListener("resize", on);
  }, []);
  const keys = q.type === "term" ? ["x", "/", "+", "−", "·", "(", ")", "²", "^", ","] : ["/", "+", "−", "·", ":", "(", ")", "²", "^", ","];
  const put = (k: string) => {
    const el = inp.current; const a = el?.selectionStart ?? v.length, b = el?.selectionEnd ?? v.length;
    const n = v.slice(0, a) + k + v.slice(b); setV(n);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + k.length, a + k.length); });
  };
  const back = () => {
    const el = inp.current; const a = el?.selectionStart ?? v.length, b = el?.selectionEnd ?? v.length;
    const from = a === b ? Math.max(0, a - 1) : a;
    setV(v.slice(0, from) + v.slice(b));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(from, from); });
  };
  useEffect(() => { api.setCheck(!v.trim() ? null : () => ({ f: mathEqual(v, S(d.answer), S(d.var) || "x") ? 1 : 0, right: S(d.answer) + (S(d.unit) ? " " + S(d.unit) : ""), given: v })); }, [v]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Img d={d} />
      {!!(d.given || d.formula) && <div className="lx-card" style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.95em" }}>
        {!!d.given && <span><b>Verilen:</b> {S(d.given)}</span>}
        {!!d.sought && <span><b>İstenen:</b> {S(d.sought)}</span>}
        {!!d.formula && <span><b>Formül:</b> <MathText text={S(d.formula)} /></span>}
      </div>}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <input ref={inp} onFocus={showKeys} className="lx-input" inputMode={q.type === "term" ? "text" : "decimal"} placeholder={q.type === "term" ? "Terimi yaz, ör. 3x + 2" : "Sonuç"} value={v} disabled={!!done} onChange={(e) => setV(e.target.value)}
          style={done ? { borderColor: done.f >= 1 ? "var(--good)" : "var(--bad)" } : undefined} />
        {S(d.unit) && <span style={{ fontWeight: 800 }}>{S(d.unit)}</span>}
      </div>
      {!done && (
        <div className="lx-mathkeys" ref={kbar} style={{ scrollMarginBottom: 16 }}>
          {keys.map((k) => <button key={k} type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => put(k)}>{k}</button>)}
          <button type="button" className="del" aria-label="Sil" onPointerDown={(e) => e.preventDefault()} onClick={back}>⌫</button>
        </div>
      )}
      {math && v.trim() && !done && <span className="lx-muted lx-small">Görünüm: <MathText text={v} /></span>}
    </div>
  );
}

function ErrorLine({ q, done, api }: P) {
  const d = q.data;
  const steps = A(d.steps).map(S);
  const ans = Number(d.answer);
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => { api.setCheck(sel === null ? null : () => ({ f: sel === ans ? 1 : 0, right: `${ans + 1}. satır`, given: `${sel + 1}. satır` })); }, [sel]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {steps.map((s, i) => <button key={i} className={"lx-opt " + (done ? (i === ans ? "ok" : i === sel ? "no" : "") : i === sel ? "sel" : "")} disabled={!!done} onClick={() => setSel(i)}>
        <span className="lx-muted" style={{ width: 22 }}>{i + 1}</span><MathText text={s} />
      </button>)}
    </div>
  );
}

/* ---------- dil: boşluk, sıfat ---------- */
function Blank({ q, done, api }: P) {
  const d = q.data;
  const [v, setV] = useState("");
  const conj = q.type === "conj";
  const [before, after] = conj ? S(d.sentence).split("___") : [S(d.before), S(d.after)];
  useEffect(() => { api.setCheck(!v.trim() ? null : () => ({ f: textEqual(v, S(d.answer)) ? 1 : 0, right: S(d.answer), given: v })); }, [v]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="lx-card" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="lx-over">{conj ? `Fiil: ${S(d.verb)}` : `Sıfat: ${S(d.base)}`}</span>
        <span className="lx-muted">{S(d.de)}</span>
      </div>
      <div style={{ fontSize: "1.2em", fontWeight: 700, lineHeight: 1.8 }}>
        {before}
        <input value={v} disabled={!!done} onChange={(e) => setV(e.target.value)} autoCapitalize="off" autoCorrect="off"
          style={{ width: 130, height: 44, margin: "0 6px", padding: "0 10px", borderRadius: 12, border: "2px solid " + (done ? (done.f >= 1 ? "var(--good)" : "var(--bad)") : "var(--primary)"), background: "var(--surface)", color: "var(--text)", font: "inherit", fontWeight: 800 }} />
        {after}
      </div>
    </div>
  );
}

function AdjTable({ q, done, api }: P) {
  const d = q.data;
  const forms = A(d.forms).map(S);
  const labels = ["eril tekil", "dişil tekil", "eril çoğul", "dişil çoğul"];
  const [v, setV] = useState<string[]>(["", "", "", ""]);
  useEffect(() => {
    api.setCheck(v.some((x) => !x.trim()) ? null : () => ({ f: v.filter((x, i) => textEqual(x, forms[i])).length / 4, right: forms.join(" · "), given: v.join(" · ") }));
  }, [v]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="lx-card"><b>{S(d.base)}</b> <span className="lx-muted">= {S(d.de)}</span></div>
      <div className="lx-grid" style={{ gap: 10 }}>
        {labels.map((l, i) => <label key={i} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span className="lx-small lx-muted">{l}</span>
          <input className="lx-input" value={v[i]} disabled={!!done} autoCapitalize="off" onChange={(e) => { const n = v.slice(); n[i] = e.target.value; setV(n); }}
            style={done ? { borderColor: textEqual(v[i], forms[i]) ? "var(--good)" : "var(--bad)" } : undefined} />
        </label>)}
      </div>
    </div>
  );
}

function Reading({ q, done, api }: P) {
  const d = q.data;
  const qs = A(d.questions) as { q: string; type: string; answer: unknown; options?: string[]; keywords?: string[] }[];
  const [ans, setAns] = useState<Record<number, string>>({});
  useEffect(() => {
    api.setCheck(Object.keys(ans).length < qs.length ? null : () => {
      const ok = qs.filter((x, i) => {
        const a = ans[i] ?? "";
        if (x.type === "tf") return a === String(x.answer);
        if (x.type === "choice") return a === String(x.answer);
        const kw = x.keywords ?? [];
        return kw.length ? kw.every((k) => norm(a).includes(norm(k))) : textEqual(a, S(x.answer));
      }).length;
      return { f: ok / qs.length, right: qs.map((x) => S(x.answer)).join(" · "), given: qs.map((_, i) => ans[i] ?? "").join(" · ") };
    });
  }, [ans]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="lx-card" style={{ lineHeight: 1.55 }}><b>{S(d.title)}</b><br />{S(d.text)}</div>
      {qs.map((x, i) => (
        <div key={i} className="lx-card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={{ fontWeight: 800 }}>{i + 1}. {x.q}</span>
          {x.type === "tf" && <div className="lx-btns">{["true", "false"].map((v) => <button key={v} className={"lx-opt " + (ans[i] === v ? "sel" : "")} style={{ minHeight: 44, justifyContent: "center" }} disabled={!!done} onClick={() => setAns({ ...ans, [i]: v })}>{v === "true" ? "Vrai" : "Faux"}</button>)}</div>}
          {x.type === "choice" && (x.options ?? []).map((o, k) => <button key={k} className={"lx-opt " + (ans[i] === String(k) ? "sel" : "")} style={{ minHeight: 44 }} disabled={!!done} onClick={() => setAns({ ...ans, [i]: String(k) })}>{o}</button>)}
          {x.type === "short" && <input className="lx-input" style={{ height: 48 }} value={ans[i] ?? ""} disabled={!!done} onChange={(e) => setAns({ ...ans, [i]: e.target.value })} />}
          {done && <span className="lx-small lx-muted">Doğrusu: {x.type === "tf" ? (x.answer ? "Vrai" : "Faux") : x.type === "choice" ? (x.options ?? [])[Number(x.answer)] : S(x.answer)}</span>}
        </div>
      ))}
    </div>
  );
}

/* ---------- serbest cevap (kendini değerlendir) ---------- */
function Free({ q, math, done, api }: P) {
  const d = q.data;
  const [v, setV] = useState("");
  const [shown, setShown] = useState(false);
  const checks = (A(d.check).length ? A(d.check) : A(d.checks).map((c) => (c as D).label)).map(S);
  const model = S(d.model) || S(d.answer);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {S(d.prompt) && <div className="lx-card">{S(d.prompt)}</div>}
      <Img d={d} />
      {A(d.hints).length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{A(d.hints).map((h, i) => <span key={i} className="lx-term">{S(h)}</span>)}</div>}
      <textarea className="lx-textarea" placeholder="Cevabını buraya yaz (isteğe bağlı)…" value={v} disabled={!!done} onChange={(e) => setV(e.target.value)} />
      {!shown && !done && <button className="lx-btn" onClick={() => setShown(true)}>Örnek cevabı göster</button>}
      {(shown || done) && <div className="lx-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {model && <><span className="lx-over">Örnek cevap</span><div style={{ lineHeight: 1.5, whiteSpace: "pre-line" }}><T t={model} math={math} /></div></>}
        {checks.length > 0 && <><span className="lx-over">Kontrol listesi</span>{checks.map((c, i) => <span key={i}>☐ {c}</span>)}</>}
      </div>}
      {shown && !done && <div className="lx-btns">
        <button className="lx-btn bad" onClick={() => api.finish({ f: 0, given: "eksik kaldı" })}>Eksik kaldı</button>
        <button className="lx-btn good" onClick={() => api.finish({ f: 1, given: "böyle yazdım" })}>Ben de böyle yazdım</button>
      </div>}
    </div>
  );
}

/** Sorunun başlığı (kartlarda ayrı gösterilmez) */
export function questionTitle(q: QItem): string {
  const d = q.data;
  if (q.type === "lern" || q.type === "adim" || q.type === "begriff" || q.type === "card" || q.type === "rf" || q.type === "reading") return "";
  if (q.type === "luecke") return "Boşlukları doldur.";
  if (q.type === "order") return "Cümleyi Fransızca kur.";
  if (q.type === "conj") return "Fiili doğru çekimle yaz.";
  if (q.type === "adjagree") return "Sıfatı doğru biçimde yaz.";
  if (q.type === "adjtable") return "Sıfatın dört biçimini yaz.";
  if (q.type === "writing") return S(d.prompt) ? "Yazma görevi" : "";
  return S(d.q);
}

/** Kelime / cümle yazma (testte) */
function VWrite({ q, done, api }: P) {
  const d = q.data;
  const [v, setV] = useState("");
  useEffect(() => {
    api.setCheck(!v.trim() ? null : () => {
      const g = gradeText(v, S(d.answer));
      return { f: g === "wrong" ? 0 : 1, right: S(d.answer), near: g === "near" ? "Küçük bir yazım/aksan farkı var" : undefined, given: v };
    });
  }, [v]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="lx-flip" style={{ minHeight: 150, background: "linear-gradient(150deg, #7B5CFF 0%, #4F7BFF 100%)", color: "#fff" }}>
        <span className="lx-over" style={{ color: "rgba(255,255,255,0.85)" }}>{S(d.label)}</span>
        <span style={{ fontSize: S(d.prompt).length > 40 ? "1.2em" : "1.7em", fontWeight: 900, lineHeight: 1.3 }}>{S(d.prompt)}</span>
      </div>
      {d.long
        ? <textarea className="lx-textarea" value={v} disabled={!!done} autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={(e) => setV(e.target.value)} placeholder="Cevabını yaz" />
        : <input className="lx-input" value={v} disabled={!!done} autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={(e) => setV(e.target.value)} placeholder="Cevabını yaz"
            style={done ? { borderColor: done.f >= 1 ? "var(--good)" : "var(--bad)" } : undefined} />}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {["é", "è", "ê", "à", "ç", "ô", "î", "û", "ë", "ä", "ö", "ü", "ß"].map((ch) => <button key={ch} className="lx-tok" style={{ minWidth: 40, height: 40, padding: "0 10px" }} disabled={!!done} onClick={() => setV(v + ch)}>{ch}</button>)}
      </div>
    </div>
  );
}
