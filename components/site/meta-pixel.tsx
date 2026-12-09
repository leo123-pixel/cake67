"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { MARKETING_CONSENT_KEY, readMarketingConsent } from "@/lib/marketing-consent";
const PUBLIC_PATHS = new Set(["/", "/cardapio", "/encomendas", "/natal"]);

type Consent = "accepted" | "rejected";
type PixelArgs = [command: string, ...parameters: (string | boolean)[]];
type Pixel = {
  (...args: PixelArgs): void;
  callMethod?: (...args: PixelArgs) => void;
  queue: PixelArgs[];
  push: (...args: PixelArgs) => void;
  loaded: boolean;
  version: string;
};

declare global {
  interface Window {
    fbq?: Pixel;
    _fbq?: Pixel;
  }
}

function loadPixel(pixelId: string): Pixel {
  if (window.fbq) return window.fbq;

  function enqueue(...args: PixelArgs) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  }
  const fbq: Pixel = Object.assign(enqueue, {
    queue: [] as PixelArgs[],
    push: enqueue,
    loaded: true,
    version: "2.0",
  });
  window.fbq = window._fbq = fbq;
  fbq("set", "autoConfig", false, pixelId);
  fbq("init", pixelId);

  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.append(script);
  return fbq;
}

export function MetaPixel({ pixelId }: { pixelId: string }) {
  const pathname = usePathname();
  const trackable = PUBLIC_PATHS.has(pathname) || /^\/produto\/[^/]+$/.test(pathname);
  const [consent, setConsent] = useState<Consent | null>();
  const [showSettings, setShowSettings] = useState(false);
  const lastPage = useRef<string | null>(null);

  useEffect(() => {
    function syncConsent(event?: StorageEvent) {
      if (event && event.key !== MARKETING_CONSENT_KEY && event.key !== null) return;
      setConsent(readMarketingConsent());
    }
    syncConsent();
    window.addEventListener("storage", syncConsent);
    return () => window.removeEventListener("storage", syncConsent);
  }, []);

  useEffect(() => {
    if (consent !== "accepted" || !trackable) {
      if (lastPage.current !== null) {
        window.fbq?.("consent", "revoke");
        lastPage.current = null;
      }
      return;
    }
    if (lastPage.current === pathname) return;
    const fbq = loadPixel(pixelId);
    fbq("consent", "grant");
    fbq("trackSingle", pixelId, "PageView");
    lastPage.current = pathname;
  }, [consent, pathname, pixelId, trackable]);

  function saveConsent(value: Consent) {
    try {
      localStorage.setItem(MARKETING_CONSENT_KEY, value);
    } catch {
      // Keep the preference for the current visit if storage is unavailable.
    }
    setConsent(value);
    setShowSettings(false);
  }

  return (
    <>
      <button type="button" className="underline" onClick={() => setShowSettings((show) => !show)}>
        Preferências de cookies
      </button>
      {(showSettings || (trackable && consent === null)) && (
        <section
          aria-label="Preferências de cookies"
          className="fixed inset-x-4 bottom-4 z-40 mx-auto max-w-lg rounded-xl border border-olive/30 bg-linen p-4 text-base text-cocoa shadow-lg"
        >
          <p className="m-0">Com sua permissão, usamos o Pixel e a API de Conversões da Meta para medir visitas, compras e o desempenho dos anúncios da Cake 67.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="rounded-md border border-cocoa px-3 py-2" onClick={() => saveConsent("rejected")}>
              Recusar cookies de marketing
            </button>
            <button type="button" className="rounded-md bg-cocoa px-3 py-2 text-linen" onClick={() => saveConsent("accepted")}>
              Aceitar
            </button>
          </div>
        </section>
      )}
    </>
  );
}
