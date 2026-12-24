"use client";

import { useLayoutEffect, useState, type CSSProperties } from "react";
import { SITE } from "@/lib/site";
import { MSG, TAG, buildWhatsAppLink, telHref } from "@/lib/whatsapp";

/**
 * Shown by app/error.tsx (in place of a page, header and footer stay) and app/global-error.tsx (in place of everything)
 * instead of Next's bare "Application error". Inline styles only, so it needs no stylesheet. It asks nothing of any
 * other host and stores nothing. A startup file that does not load never gets here: lib/keep-page.ts.
 */
const C = { page: "#FDFCF0", text: "#4A4A4A", main: "#5B1E70", small: "#8A6318" };

const button: CSSProperties = { display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 48, padding: "10px 24px", borderRadius: 999, border: `1.5px solid ${C.main}`, font: "inherit", fontWeight: 600, textDecoration: "none", cursor: "pointer" };
const filled: CSSProperties = { ...button, background: C.main, color: C.page };
const plain: CSSProperties = { ...button, background: "transparent", color: C.main };

/** The address the browser itself loaded, if the visitor has since come to another page by a link inside the site. */
function landedElsewhere(): URL | null {
  try {
    const landing = new URL(performance.getEntriesByType("navigation")[0].name);
    return landing.pathname === window.location.pathname ? null : landing;
  } catch {
    return null;
  }
}

export function ErrorFallback({ error }: { error: Error }) {
  const [shown, setShown] = useState(false);
  // A page whose script did not load after a press on a link: load that page the ordinary way. Only once: after that
  // the browser itself has loaded this address. What the visit's first address said after "?" goes along: it may say that
  // an advert brought the visitor, and nothing else keeps that.
  useLayoutEffect(() => {
    const landing = error?.name === "ChunkLoadError" && navigator.onLine ? landedElsewhere() : null;
    const { pathname, search, hash } = window.location;
    if (!landing) setShown(true);
    else if (landing.search && !search) window.location.replace(pathname + landing.search + hash);
    else window.location.reload();
  }, [error]);

  return (
    <section data-error-fallback="" style={{ visibility: shown ? "visible" : "hidden", boxSizing: "border-box", minHeight: "70vh", display: "flex", alignItems: "center", padding: "64px 20px", background: C.page, color: C.text, fontFamily: "var(--font-body, system-ui), system-ui, sans-serif", fontSize: 17, lineHeight: 1.6 }}>
      <div style={{ width: "100%", maxWidth: 640, margin: "0 auto" }}>
        <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: C.small }}>{SITE.name}</p>
        <h1 style={{ margin: "12px 0 0", fontFamily: "var(--font-display, Georgia), Georgia, serif", fontSize: "clamp(34px, 7vw, 52px)", lineHeight: 1.1, fontWeight: 600, color: C.main }}>This page did not load properly</h1>
        <p style={{ margin: "16px 0 0" }}>You can still book or ask a question on WhatsApp or by phone, or load the page again.</p>
        <div style={{ marginTop: 28, display: "flex", flexWrap: "wrap", gap: 12 }}>
          <a href={buildWhatsAppLink(MSG.book, TAG.notFound)} target="_blank" rel="noopener" style={filled}>
            Book on WhatsApp
          </a>
          <a href={telHref} style={plain}>
            Call {SITE.phoneDisplay}
          </a>
          <button type="button" onClick={() => window.location.reload()} style={plain}>
            Load the page again
          </button>
        </div>
      </div>
    </section>
  );
}
