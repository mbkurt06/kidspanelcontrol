import { MinuteStepper } from "./MinuteStepper";
import { Info } from "./Info";

/** Konu çalışma ve test kuralları (test ayarı; study_tests.mix içinde) */
export const GATE_KEYS = ["gate", "start_topics", "mastered_after", "half_below", "lock_after"] as const;
export function gatePick(mix: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const m = mix ?? {};
  return Object.fromEntries(GATE_KEYS.filter((k) => m[k] !== undefined && m[k] !== null).map((k) => [k, m[k]]));
}

type M = Record<string, unknown>;
export function GateRules({ mix, onChange }: { mix: M | null | undefined; onChange: (m: M) => void }) {
  const m = mix ?? {};
  const on = m.gate !== "off";
  const num = (k: string, d: number) => (typeof m[k] === "number" ? (m[k] as number) : Number(m[k]) || d);
  const set = (k: string, v: unknown) => onChange({ ...m, [k]: v });
  return (
    <div className="extra-group" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <label className="check">
        <input type="checkbox" checked={on} onChange={(e) => set("gate", e.target.checked ? "on" : "off")} />
        🎯 Konu çalışma kuralları
        <Info>Testlerde yalnız ilk konular ve çocuğun öğrenme yolunda bitirdiği konular sorulur. Testlerde birkaç kez doğru cevaplanan soru bir daha gelmez. %50 altında her doğru yarım dakika kazandırır. Bir derste günde 2 test %50'nin altında kalırsa testler kilitlenir; çocuk Eksiklerim'deki konuları %80 ile çalışıp tekrar testini geçince açılır.</Info>
      </label>
      {on && <>
        <div className="extra-row"><span className="muted small">Baştan açık konu</span>
          <MinuteStepper value={num("start_topics", 4)} onChange={(v) => set("start_topics", v)} min={0} max={30} unit="konu" label="Başlangıç konuları" /></div>
        <div className="extra-row"><span className="muted small">Öğrenildi sayılır</span>
          <MinuteStepper value={num("mastered_after", 3)} onChange={(v) => set("mastered_after", v)} min={1} max={10} unit="doğru" label="Öğrenildi" /></div>
        <div className="extra-row"><span className="muted small">Yarım dakika sınırı</span>
          <MinuteStepper value={num("half_below", 50)} onChange={(v) => set("half_below", v)} min={0} max={100} step={5} unit="%" label="Sınır" /></div>
        <div className="extra-row"><span className="muted small">Kilit: günde başarısız test</span>
          <MinuteStepper value={num("lock_after", 2)} onChange={(v) => set("lock_after", v)} min={1} max={10} unit="test" label="Kilit" /></div>
      </>}
    </div>
  );
}
