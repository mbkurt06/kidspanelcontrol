import { MinuteStepper } from "./MinuteStepper";
import { Info } from "./Info";

/** Görev testinde soruların çocuğun geçmişine göre dağılımı (her çocuğa ayrı seçilir) */
export type Pick = { wrong: number; once: number; solid: number; new: number };
export const PICK_DEFAULT: Pick = { wrong: 40, once: 20, solid: 10, new: 30 };
const ROWS: [keyof Pick, string][] = [
  ["wrong", "❌ Yanlış yaptıkları"],
  ["once", "↺ Bir kez doğru yaptıkları"],
  ["solid", "✅ İki kez ve daha çok doğru"],
  ["new", "✨ Hiç çözmedikleri (yeni)"],
];
export const pickOf = (mix: Record<string, unknown> | null | undefined): Pick => ({ ...PICK_DEFAULT, ...((mix?.pick as Partial<Pick>) ?? {}) });

export function PickMix({ value, onChange }: { value: Pick; onChange: (p: Pick) => void }) {
  const sum = ROWS.reduce((a, [k]) => a + (Number(value[k]) || 0), 0);
  return (
    <div className="field">
      <span>Soru seçimi (çocuğa göre) <Info>Testi kim çözerse ona özel seçilir: aynı görevi Ayşe'ye ve Zeynep'e atasan ikisine de kendi yanlışları gelir. Bir türde yeterli soru yoksa kalan yer sırayla yeni, bir kez doğru, yanlış ve pekişmiş sorularla dolar. Sorular karışık sırayla gelir.</Info></span>
      {ROWS.map(([k, l]) => (
        <div key={k} className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <span className="small">{l}</span>
          <MinuteStepper value={Number(value[k]) || 0} onChange={(v) => onChange({ ...value, [k]: v })} min={0} max={100} step={5} unit="%" label={l} />
        </div>
      ))}
      <span className={`tiny ${sum === 100 ? "muted" : "danger-text"}`}>Toplam %{sum}{sum !== 100 ? " — oranlar toplama göre bölünür" : ""} · <button type="button" className="btn ghost small" onClick={() => onChange(PICK_DEFAULT)}>Varsayılana dön</button></span>
    </div>
  );
}

/** Testten çıkış hakkı: test sürerken telefon Orbit'e kilitli; her "Çık" bir hak */
export function ExitLimit({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
      <span className="small">Testten çıkış hakkı <Info>Test sürerken telefon Orbit'e kilitlenir (aramalar açık). Çocuk testten bu kadar kez çıkıp sonra kaldığı yerden devam edebilir. Hakkı bitince testi bitirmeden çıkamaz.</Info></span>
      <MinuteStepper value={value} onChange={onChange} min={0} max={10} unit="kez" label="Çıkış hakkı" />
    </div>
  );
}
