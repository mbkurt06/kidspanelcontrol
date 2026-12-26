/** Cevap karşılaştırma: sayılar, terimler, metin */

export const norm = (s: string) =>
  s.toLowerCase().normalize("NFC").replace(/[’`´]/g, "'").replace(/[.,!?;:«»"„“”]/g, " ").replace(/\s+/g, " ").trim();

/** Basit ve güvenli matematik ifadesi hesaplama (yalnızca sayılar, + − · : / ^ ( ) ve tek değişken) */
export function evalExpr(src: string, vars: Record<string, number> = {}): number | null {
  let s = src.replace(/[−–]/g, "-").replace(/[·×]/g, "*").replace(/:/g, "/").replace(/,/g, ".").replace(/\s+/g, "");
  s = s.replace(/²/g, "^2").replace(/³/g, "^3");
  if (!/^[0-9a-z.+\-*/^()]*$/i.test(s) || !s) return null;
  // örtük çarpma: 2x, 2(, )(, x(, )x
  s = s.replace(/(\d)([a-z(])/gi, "$1*$2").replace(/\)([0-9a-z(])/gi, ")*$1").replace(/([a-z])\(/gi, "$1*(");
  let i = 0;
  const peek = () => s[i];
  const num = (): number => {
    if (peek() === "(") { i++; const v = add(); if (s[i] !== ")") throw 0; i++; return v; }
    if (peek() === "-") { i++; return -pow(); }
    if (peek() === "+") { i++; return pow(); }
    const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (m) { i += m[0].length; return parseFloat(m[0]); }
    const v = /^[a-z]/i.exec(s.slice(i));
    if (v) { i++; const k = v[0].toLowerCase(); if (!(k in vars)) throw 0; return vars[k]; }
    throw 0;
  };
  const pow = (): number => { const b = num(); if (peek() === "^") { i++; return Math.pow(b, pow()); } return b; };
  const mul = (): number => { let v = pow(); while (peek() === "*" || peek() === "/") { const o = s[i++]; const r = pow(); v = o === "*" ? v * r : v / r; } return v; };
  const add = (): number => { let v = mul(); while (peek() === "+" || peek() === "-") { const o = s[i++]; const r = mul(); v = o === "+" ? v + r : v - r; } return v; };
  try { const v = add(); return i === s.length && Number.isFinite(v) ? v : null; } catch { return null; }
}

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

/** Sayı veya terim cevabı doğru mu? */
export function mathEqual(given: string, answer: string, v = "x"): boolean {
  if (norm(given) === norm(answer)) return true;
  const a1 = evalExpr(given), b1 = evalExpr(answer);
  if (a1 !== null && b1 !== null) return close(a1, b1);
  const pts = [1.37, -2.6, 0.5];
  const key = (v || "x").toLowerCase();
  return pts.every((p) => {
    const a = evalExpr(given, { [key]: p }), b = evalExpr(answer, { [key]: p });
    return a !== null && b !== null && close(a, b);
  });
}

export function textEqual(given: string, answer: string, alts: string[] = []): boolean {
  const g = norm(given);
  return [answer, ...alts].some((a) => norm(a) === g);
}

export const shuffle = <T,>(a: T[]): T[] => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
