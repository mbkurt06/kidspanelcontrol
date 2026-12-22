import { useEffect, useState } from "react";

/**
 * "Galeriye kaydet": fotoğrafları önceden indirir, dokununca paylaşım sayfasını açar
 * (iPhone'da "N Görüntüyü Kaydet" → Fotoğraflar). Paylaşım yoksa dosyaları indirir.
 * iPhone paylaşımı dokunuşla hemen açılmalı; bu yüzden dosyalar dokunmadan önce hazırlanır.
 */
export function SavePhotos({ urls, name, label = "📥 Galeriye kaydet" }: { urls: (string | undefined)[]; name: string; label?: string }) {
  const [files, setFiles] = useState<File[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "done">("loading");
  const key = urls.join("|");
  useEffect(() => {
    let off = false;
    const list = urls.filter((u): u is string => !!u);
    if (!list.length) return;
    setState("loading");
    Promise.all(list.map(async (u, i) => {
      const r = await fetch(u);
      if (!r.ok) throw new Error(String(r.status));
      const b = await r.blob();
      const type = b.type && b.type.startsWith("image/") ? b.type : "image/jpeg";
      const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
      return new File([b], `${safe(name)}-${i + 1}.${ext}`, { type });
    }))
      .then((fs) => { if (!off) { setFiles(fs); setState("ready"); } })
      .catch(() => { if (!off) setState("error"); });
    return () => { off = true; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (!files?.length) return;
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    try {
      if (nav.canShare?.({ files })) {
        await nav.share({ files, title: name });
      } else {
        for (const f of files) {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(f);
          a.download = f.name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        }
      }
      setState("done");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setState("ready");
    }
  }
  const n = urls.filter(Boolean).length;
  if (!n) return null;
  return (
    <button type="button" className="pill-btn" disabled={state === "loading" || state === "error"} onClick={save}>
      {state === "loading" ? "Fotoğraflar hazırlanıyor…" : state === "error" ? "Fotoğraflar indirilemedi" : state === "done" ? `✓ ${label.replace("📥 ", "")} (${n})` : `${label} (${n})`}
    </button>
  );
}

const safe = (s: string) => s.replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "foto";
