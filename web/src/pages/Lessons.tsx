import { Link } from "react-router-dom";
import { SUBJECTS } from "../lib/subjects";

const LESSONS = [
  { key: "math", icon: "➗", name: "Matematik", to: "/math", note: "Rapor, testler, konular (Lambacher Schweizer 7)" },
  { key: "fr", icon: "🇫🇷", name: "Fransızca", to: "/vocab", note: "Rapor, testler, üniteler" },
  { key: "en", icon: "🇬🇧", name: "İngilizce", to: "/english", note: "Kelimeler, testler (Fransızca gibi)" },
  ...SUBJECTS.map((x) => ({ key: x.code, icon: x.icon, name: x.name, to: `/subject/${x.code}`, note: x.note })),
];

export default function Lessons() {
  return (
    <div className="stack">
      <header className="page-head"><h1>Ders</h1></header>
      <div className="stack">
        {LESSONS.map((l) =>
          l.to ? (
            <Link key={l.key} to={l.to} className="card lesson-row">
              <span className="lesson-icon">{l.icon}</span>
              <span className="grow"><b>{l.name}</b><span className="muted small">{l.note}</span></span>
              <span className="muted">›</span>
            </Link>
          ) : (
            <div key={l.key} className="card lesson-row disabled">
              <span className="lesson-icon">{l.icon}</span>
              <span className="grow"><b>{l.name}</b><span className="muted small">{l.note}</span></span>
            </div>
          ),
        )}
      </div>
    </div>
  );
}
