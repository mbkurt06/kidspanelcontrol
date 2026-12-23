import { Fragment, type ReactNode } from "react";

/*
 * Matematik yazımı (telefondaki MathUi.kt ile aynı dil):
 *  3/4 kesir · {..}/{..} grup kesir · x^2 üs · [6>2] üstü çizili (sadeleştirme)
 *  3/4@3 paydanın altında (3) genişletme etiketi · ‹·3› renkli çarpan
 */
type MN =
  | { k: "t"; s: string }
  | { k: "fr"; n: MN[]; d: MN[]; tag?: string }
  | { k: "sup"; e: MN[] }
  | { k: "st"; old: string; neu: string }
  | { k: "acc"; e: MN[] };

const isWord = (c: string) => /[\p{L}\p{N}]/u.test(c);

class Parser {
  i = 0;
  constructor(private s: string) {}
  parse(stop?: string): MN[] {
    const out: MN[] = [];
    let buf = "";
    const flush = () => { if (buf) { out.push({ k: "t", s: buf }); buf = ""; } };
    const frac = (n: MN[]) => { this.i++; const d = this.operand(); out.push({ k: "fr", n, d, tag: this.tag() }); };
    const s = this.s;
    while (this.i < s.length) {
      const c = s[this.i];
      if (stop && c === stop) { this.i++; break; }
      if (c === "{") { this.i++; flush(); const g = this.parse("}"); if (this.peekSlash()) frac(g); else out.push(...g); }
      else if (c === "[" && s.indexOf("]", this.i) > this.i) { flush(); const st = this.strike(); if (this.peekSlash() && this.nextIsOperand()) frac([st]); else out.push(st); }
      else if (c === "‹") { this.i++; flush(); out.push({ k: "acc", e: this.parse("›") }); }
      else if (c === "^") { this.i++; flush(); out.push({ k: "sup", e: this.supOperand() }); }
      else if (isWord(c)) {
        const st = this.i;
        while (this.i < s.length && (isWord(s[this.i]) || (s[this.i] === "," && this.i + 1 < s.length && /\d/.test(s[this.i + 1])))) this.i++;
        const tok = s.slice(st, this.i);
        if (this.peekSlash() && (/\d/.test(tok) || tok.length === 1) && this.nextIsOperand()) { flush(); frac([{ k: "t", s: tok }]); }
        else buf += tok;
      } else { buf += c; this.i++; }
    }
    flush();
    return out;
  }
  private strike(): MN {
    const close = this.s.indexOf("]", this.i);
    const body = this.s.slice(this.i + 1, close);
    this.i = close + 1;
    const k = body.indexOf(">");
    return k < 0 ? { k: "st", old: body, neu: "" } : { k: "st", old: body.slice(0, k), neu: body.slice(k + 1) };
  }
  private tag(): string | undefined {
    if (this.s[this.i] !== "@") return undefined;
    const st = ++this.i;
    while (this.i < this.s.length && (isWord(this.s[this.i]) || this.s[this.i] === ",")) this.i++;
    return this.s.slice(st, this.i);
  }
  private peekSlash() { return this.s[this.i] === "/"; }
  private nextIsOperand() { const c = this.s[this.i + 1]; return c !== undefined && (isWord(c) || c === "{" || c === "["); }
  private operand(): MN[] {
    if (this.s[this.i] === "{") { this.i++; return this.parse("}"); }
    if (this.s[this.i] === "[") return [this.strike()];
    const st = this.i;
    while (this.i < this.s.length && (isWord(this.s[this.i]) || (this.s[this.i] === "," && /\d/.test(this.s[this.i + 1] ?? "")))) this.i++;
    return [{ k: "t", s: this.s.slice(st, this.i) }];
  }
  private supOperand(): MN[] {
    const c = this.s[this.i];
    if (c === "(" || c === "{") { this.i++; return this.parse(c === "(" ? ")" : "}"); }
    const st = this.i;
    if (this.s[this.i] === "-") this.i++;
    while (this.i < this.s.length && isWord(this.s[this.i])) this.i++;
    return [{ k: "t", s: this.s.slice(st, this.i) }];
  }
}

const pretty = (s: string) => {
  let r = s.replace(/\*/g, "·").replace(/ - /g, " − ").replace(/\(-/g, "(−");
  if (r.startsWith("-")) r = "−" + r.slice(1);
  return r;
};
const prettyOp = (s: string) => pretty(s).replace(/·/g, " · ").replace(/:/g, " : ").replace(/ {2,}/g, " ");

function Nodes({ nodes, den }: { nodes: MN[]; den?: boolean }): ReactNode {
  return nodes.map((n, i) => {
    switch (n.k) {
      case "t": return <Fragment key={i}>{pretty(n.s)}</Fragment>;
      case "fr":
        return (
          <span key={i} className="mt-fr">
            <span className="mt-num"><Nodes nodes={n.n} /></span>
            <span className="mt-den"><Nodes nodes={n.d} den /></span>
            {n.tag ? <span className="mt-tag">({n.tag})</span> : null}
          </span>
        );
      case "sup": return <sup key={i}><Nodes nodes={n.e} /></sup>;
      case "acc": return <span key={i} className="mt-acc">{n.e.map((e, j) => e.k === "t" ? <Fragment key={j}>{prettyOp(e.s)}</Fragment> : <Nodes key={j} nodes={[e]} den={den} />)}</span>;
      case "st":
        return (
          <span key={i} className={"mt-st" + (den ? " mt-st-den" : "")}>
            <span className="mt-st-old">{pretty(n.old)}</span>
            {n.neu ? <span className="mt-st-new">{n.neu}</span> : null}
          </span>
        );
    }
  });
}


/** Kesirleri üst üste çizer; boşluklarla ayrılmış kelimeler satır kırılabilir */
export function MathText({ text, className }: { text: string; className?: string }) {
  const words = text.split(" ").filter(Boolean);
  return (
    <span className={"mt " + (className ?? "")}>
      {words.map((w, i) => <span key={i} className="mt-w"><Nodes nodes={new Parser(w).parse()} /></span>)}
    </span>
  );
}

/** Metin içinde kesir varsa kesir olarak çizer, yoksa düz metin (sorular için; satır sonlarını korur) */
export function MathPara({ text, className }: { text: string; className?: string }) {
  return (
    <span className={className} style={{ display: "block" }}>
      {text.split("\n").map((l, i) => <span key={i} style={{ display: "block" }}><MathText text={l} /></span>)}
    </span>
  );
}

/** Çözüm: her satır bir adım; "   | " notları ayrı ↳ satırları; Merke:/Definition: kutuları */
export function MathSolution({ sol }: { sol: string }) {
  return (
    <div className="stack" style={{ gap: 4 }}>
      {sol.split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => {
        if (l.startsWith("Merke:") || l.startsWith("Definition:")) {
          const merke = l.startsWith("Merke:");
          return (
            <div key={i} className={"mt-box " + (merke ? "mt-merke" : "mt-def")}>
              <div className="tiny" style={{ fontWeight: 600 }}>{merke ? "📘 Merke" : "📗 Definition"}</div>
              <span className="small"><MathText text={l.replace(/^(Merke|Definition):\s*/, "")} /></span>
            </div>
          );
        }
        const [a, ...notes] = l.split("   | ");
        return (
          <div key={i} className="stack" style={{ gap: 0 }}>
            <span className="small"><MathText text={a.trim()} /></span>
            {notes.map((n, j) => <span key={j} className="tiny muted" style={{ paddingLeft: 8 }}>↳ <MathText text={n.trim()} /></span>)}
          </div>
        );
      })}
    </div>
  );
}

/** Gösterim işaretlerini düz metne çevirir (kopyalama için) */
export function mathPlain(s: string): string {
  return s
    .replace(/\[([^>\]]+)>[^\]]*\]/g, "$1")
    .replace(/‹([^›]*)›/g, "$1")
    .replace(/@\d+/g, "")
    .replace(/\{([^{}]*)\}\/\{([^{}]*)\}/g, "($1)/($2)")
    .replace(/\{([^{}]*)\}\//g, "($1)/")
    .replace(/\/\{([^{}]*)\}/g, "/($1)");
}

/** Soruyu (varsa fotoğrafla) panoya kopyalar. Döner: "both" | "text" */
export async function copyQuestion(ref: string, d: Record<string, unknown>): Promise<"both" | "text"> {
  const lines: string[] = [];
  if (ref) lines.push(`Mathematik Klasse 7 – ${ref}`, "");
  if (typeof d.q === "string" && d.q.trim()) lines.push(mathPlain(d.q));
  if (typeof d.expr === "string" && d.expr.trim()) lines.push("", mathPlain(d.expr));
  if (Array.isArray(d.options)) {
    lines.push("", "Antwortmöglichkeiten:");
    (d.options as string[]).forEach((o, k) => lines.push(`${String.fromCharCode(65 + k)}) ${mathPlain(String(o))}`));
  }
  const img = typeof d.img === "string" && d.img.startsWith("data:image") ? d.img : null;
  if (img) lines.push("", "(Abbildung siehe Bild)");
  const text = lines.join("\n").trim();
  if (img && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      const png = await new Promise<Blob>((res, rej) => {
        const im = new Image();
        im.onload = () => {
          const c = document.createElement("canvas");
          c.width = im.naturalWidth; c.height = im.naturalHeight;
          const g = c.getContext("2d")!;
          g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0);
          c.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png");
        };
        im.onerror = () => rej(new Error("img"));
        im.src = img;
      });
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), "image/png": png })]);
      return "both";
    } catch { /* metne düş */ }
  }
  await navigator.clipboard.writeText(text);
  return "text";
}
