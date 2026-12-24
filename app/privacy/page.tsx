import type { Metadata } from "next";
import { CookieSettingsButton, CountsSwitch } from "@/components/CookieConsent";
import { Rich } from "@/components/Rich";
import { fmString, loadDoc } from "@/lib/content";
import { pageMetadata } from "@/lib/seo";
import { sharedCopy } from "@/lib/shared";
import { SITE } from "@/lib/site";

const doc = loadDoc("privacy.md");

export const metadata: Metadata = pageMetadata({
  title: fmString(doc, "title"),
  description: fmString(doc, "description"),
  path: "/privacy/",
});

/** A paragraph that is exactly this renders the "Cookie settings" control (privacy.md has it only inside {{#if google_ads}}). */
const SETTINGS_BUTTON = "{{cookie_settings_button}}";

/** The same for the visitor counts switch ({{#if visitor_counts}}). */
const COUNTS_SWITCH = "{{counts_switch}}";

interface Chunk {
  h2?: string;
  paras: string[];
}

export default function PrivacyPage() {
  // privacy.md has no `## id` sections: an h1, an intro, then plain `## heading` chunks.
  const chunks: Chunk[] = [{ paras: [] }];
  let h1 = "";
  const shared = sharedCopy();
  for (const line of doc.preamble.lines) {
    if (line.startsWith("# ")) h1 = line.slice(2).trim();
    else if (line.startsWith("## ")) chunks.push({ h2: line.slice(3).trim(), paras: [] });
    else chunks[chunks.length - 1].paras.push(line.trim());
  }

  return (
    <article className="container-x max-w-[720px] py-12 xl:py-20">
      <h1 className="t-display text-plum">{h1}</h1>
      {chunks.map((c, i) => (
        // The id is what the cookie banner links to: /privacy/#visitor-counts.
        <section key={c.h2 ?? i} id={c.h2?.toLowerCase().replace(/[^a-z0-9]+/g, "-")} className="mt-8">
          {c.h2 && <h2 className="t-h3">{c.h2}</h2>}
          <div className="prose-sst mt-3 space-y-4">
            {c.paras.map((p, j) =>
              p === COUNTS_SWITCH ? (
                shared.counts ? (
                  <CountsSwitch key={j} text={shared.counts} buttonClassName="btn btn-secondary mt-2" />
                ) : null
              ) : p === SETTINGS_BUTTON ? (
                SITE.googleAds.id ? (
                  <p key={j}>
                    <CookieSettingsButton className="btn btn-secondary">{shared.cookies?.settings}</CookieSettingsButton>
                  </p>
                ) : null
              ) : (
                <p key={j}>
                  <Rich text={p} />
                </p>
              ),
            )}
          </div>
        </section>
      ))}
    </article>
  );
}
