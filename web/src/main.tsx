import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import App from "./App";
import { DeviceLearnApp } from "./learn/LearnApp";

// iPhone ana ekran uygulaması: 100dvh durum çubuğu kadar kısa ölçülüyor (altta boş şerit). Gerçek ekran yüksekliğini kullan.
function setAppHeight() {
  const nav = navigator as Navigator & { standalone?: boolean };
  const land = window.matchMedia("(orientation: landscape)").matches;
  const h = nav.standalone ? (land ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height)) : window.innerHeight;
  document.documentElement.style.setProperty("--app-h", h + "px");
}
setAppHeight();
window.addEventListener("resize", setAppHeight);
window.addEventListener("orientationchange", () => setTimeout(setAppHeight, 300));
import "./styles.css";
import { applyTheme } from "./lib/theme";

applyTheme();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <HashRouter>
      {(window as unknown as { OrbitDevice?: unknown }).OrbitDevice
        // Çocuğun telefonundaki Orbit uygulaması: yalnız Dersler modülü (ebeveyn girişi yok)
        ? <Routes><Route path="/learn/*" element={<DeviceLearnApp />} /><Route path="*" element={<Navigate to="/learn" replace />} /></Routes>
        : <App />}
    </HashRouter>
  </React.StrictMode>
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

// Yeni sürüm yayınlanınca panel kendiliğinden yenilensin (ana ekrandan açılan uygulama eski sürümde kalıyordu).
if (import.meta.env.PROD) {
  const mine = () => [...document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]')].map((s) => new URL(s.src).pathname).find((p) => p.includes("/assets/"));
  const current = mine();
  let checking = false;
  const check = async () => {
    if (checking || !current || document.visibilityState !== "visible") return;
    checking = true;
    try {
      const html = await (await fetch("/", { cache: "no-store" })).text();
      const latest = html.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/)?.[1];
      const typing = document.activeElement && ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
      if (latest && new URL(latest, location.href).pathname !== current && !typing) location.reload();
    } catch {
      /* çevrimdışı */
    } finally {
      checking = false;
    }
  };
  document.addEventListener("visibilitychange", check);
  window.addEventListener("focus", check);
  setInterval(check, 5 * 60_000);
}
