import { useEffect, useRef } from "react";

let seq = 0;
/** Kod ile yapılan geri adımlar: bunların popstate olayı pencere kapatmaz */
let pendingBack = 0;
/** Açık pencereler: id → kapatma */
const open = new Map<number, () => void>();
let listening = false;

function onPop() {
  if (pendingBack > 0) { pendingBack--; return; }
  const cur = Number(window.history.state?.orbitSheet ?? 0);
  for (const [id, close] of [...open.entries()].sort((a, b) => b[0] - a[0])) {
    if (id > cur) { open.delete(id); close(); }
  }
}

/**
 * Açık bir sayfa/pencere (sheet) için tarayıcı geçmişine bir adım ekler.
 * iPhone'da soldan sağa kaydırma ya da geri tuşu sadece bu pencereyi kapatır, bir üst sayfaya döner.
 */
export function useBackClose(onClose: () => void) {
  const cb = useRef(onClose);
  cb.current = onClose;
  useEffect(() => {
    if (!listening) { window.addEventListener("popstate", onPop); listening = true; }
    const id = ++seq;
    window.history.pushState({ ...(window.history.state ?? {}), orbitSheet: id }, "");
    open.set(id, () => cb.current());
    return () => {
      // Düğmeyle kapandıysa eklediğimiz geçmiş adımını geri al
      if (open.delete(id) && window.history.state?.orbitSheet === id) { pendingBack++; window.history.back(); }
    };
  }, []);
}
