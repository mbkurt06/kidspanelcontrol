import { Link } from "react-router-dom";
import { SUBJECTS } from "../lib/subjects";

const LESSONS = [
  { key: "math", icon: "➗", name: "Matematik", to: "/math" },
  { key: "fr", icon: "🇫🇷", name: "Fransızca", to: "/vocab" },
  { key: "en", icon: "🇬🇧", name: "İngilizce", to: "/english" },
  ...SUBJECTS.map((x) => ({ key: x.code, icon: x.icon, name: x.name, to: `/subject/${x.code}` })),
];

/** Dersler: konular, sorular, testler (çocuklarla ilgili analizler Analiz sekmesinde) */
export default function Lessons() {
  return (
    <div className="stack">
      <header className="page-head"><h1>Ders</h1></header>
      <div className="card lesson-list">
        {LESSONS.map((l) => (
          <Link key={l.key} to={l.to} className="lesson-line">
            <span className="lesson-ico">{l.icon}</span>
            <span className="grow">{l.name}</span>
            <span className="muted">›</span>
          </Link>
        ))}
      </div>
      <div className="card lesson-list">
        <Link to="/lessons/audit" className="lesson-line">
          <span className="lesson-ico">🔍</span>
          <span className="grow">İçerik denetimi</span>
          <span className="muted">›</span>
        </Link>
      </div>
    </div>
  );
}
