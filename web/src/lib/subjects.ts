/** Kitaptan gelen dersler: study_items türleri ortak (begriff, wahl, luecke, rf, reihe, gruppe, beschrift, rechnen, frei) */
export type SubjectCfg = { code: string; icon: string; name: string; de: string; note: string };
export const SUBJECTS: SubjectCfg[] = [
  { code: "deu", icon: "📖", name: "Almanca", de: "Deutsch", note: "Begriffe, Grammatik, Rechtschreibung, Lesen" },
  { code: "bio", icon: "🧬", name: "Biyoloji", de: "Biologie", note: "Begriffe, Beschriften, Zuordnen, Abläufe" },
  { code: "geo", icon: "🌍", name: "Coğrafya", de: "Erdkunde", note: "Begriffe, Karten, Klima, Landschaften" },
  { code: "phys", icon: "⚡", name: "Fizik", de: "Physik", note: "Größen, Formeln, Einheiten, Rechnen" },
  { code: "hist", icon: "🏛️", name: "Tarih", de: "Geschichte", note: "Begriffe, Zeitleiste, Personen, Ursachen" },
  { code: "eth", icon: "⚖️", name: "Etik", de: "Ethik", note: "Begriffe, Argumente, Dilemmata" },
];
export const subjectByCode = (c: string) => SUBJECTS.find((s) => s.code === c);
/** Test seçimi için tüm dersler */
export const ALL_SUBJECTS: { code: string; label: string; to: string }[] = [
  { code: "fr", label: "🇫🇷 Fransızca", to: "/vocab" },
  { code: "en", label: "🇬🇧 İngilizce", to: "/english" },
  { code: "math", label: "➗ Matematik", to: "/math" },
  ...SUBJECTS.map((s) => ({ code: s.code, label: `${s.icon} ${s.name}`, to: `/subject/${s.code}` })),
];
export const testsLink = (code: string) => `${ALL_SUBJECTS.find((s) => s.code === code)?.to ?? "/vocab"}?tab=tests`;
