// Pulls the header, footer, sticky bar and closing band copy out of content/_shared.md.
import { fill, loadDoc, section, type Block } from "@/lib/content";
import { COUNTS, SITE } from "@/lib/site";

function after(block: Block, prefix: string): string {
  const stripped = block.lines.map((l) => l.replace(/^-\s+/, ""));
  const hit = stripped.find((l) => l.startsWith(prefix));
  if (!hit) throw new Error(`_shared.md: line starting "${prefix}" not found in ${block.id}`);
  return hit.slice(prefix.length).trim();
}

export interface NavItem {
  label: string;
  href: string;
}

/** Words of the visitor counts switch (components/CountsSwitch.tsx). */
function countsCopy(b: Block) {
  return {
    name: after(b, "Name:"),
    on: after(b, "On:"),
    switch: after(b, "Turned off:"),
    unsaved: after(b, "Turned off, not saved:"),
    reject: after(b, "Off by Reject:"),
    earlier: after(b, "Off by earlier Reject:"),
    signal: after(b, "Off by browser signal:"),
    storage: after(b, "Off by blocked storage:"),
    turnOff: after(b, "Turn off button:"),
    turnOn: after(b, "Turn on button:"),
  };
}

function cookieCopy(cookie: Block, counts: boolean) {
  const [privacyLabel, privacyHref] = after(cookie, "Privacy link:").split(" -> ").map((x) => x.trim());
  const [countsLabel, countsHref] = counts ? after(cookie, "Counts link:").split(" -> ").map((x) => x.trim()) : [];
  return {
    banner: {
      title: after(cookie, "Title:"),
      body: fill(after(cookie, "Text:")),
      privacyLabel,
      privacyHref,
      accept: after(cookie, "Accept button:"),
      reject: after(cookie, "Reject button:"),
      nowAccepted: after(cookie, "After accepting:"),
      nowRejected: after(cookie, "After rejecting:"),
      counts: counts ? { body: fill(after(cookie, "Counts text:")), linkLabel: countsLabel, linkHref: countsHref } : undefined,
    },
    settings: after(cookie, "Settings button:"),
  };
}

export function sharedCopy() {
  const doc = loadDoc("_shared.md");
  const header = section(doc, "header");
  const sticky = section(doc, "sticky-bar");
  const closing = section(doc, "closing-band");
  const footer = section(doc, "footer");
  // Only needed (and only required to exist) while the Google Ads tag is configured.
  const cookie = SITE.googleAds.id ? section(doc, "cookie-banner") : null;
  const countsOn = COUNTS.visitorCounts.on && COUNTS.visitorCounts.endpoint !== "";

  const nav: NavItem[] = after(header, "Nav:")
    .split(" · ")
    .map((p) => {
      const [label, href] = p.split(" -> ");
      return { label: label.trim(), href: href.trim() };
    });

  const stickyIcon = sticky.lines.find((l) => l.includes("Icon button")) ?? "";
  const stickyAria = /aria-label "([^"]+)"/.exec(stickyIcon)?.[1] ?? "Menu";

  const col1 = after(footer, "Column 1 (brand):").split(" · ");
  const col4 = after(footer, "Column 4 (pages):")
    .split(" · ")
    .map((s) => s.trim());

  const headings = footer.lines.filter((l) => l.startsWith("- Heading:")).map((l) => l.replace("- Heading:", "").trim());

  const sub = closing.subs[0];
  return {
    wordmark1: after(header, "Wordmark line 1:"),
    wordmark2: after(header, "Wordmark line 2:"),
    nav,
    bookLabel: header.actions[0]?.label ?? "Book on WhatsApp",
    menuLabel: "Menu",
    stickyLabel: sticky.actions[0]?.label ?? "Book on WhatsApp",
    stickyAria,
    closing: {
      eyebrow: closing.eyebrow ?? "",
      title: sub.h3,
      body: sub.paras[0],
      button: sub.actions[0].label,
      phoneLine: (sub.bullets.find((b) => b.startsWith("Line under the button:")) ?? "")
        .replace("Line under the button:", "")
        .trim(),
    },
    footer: {
      name: col1[1]?.trim() ?? "",
      blurb: col1[2]?.trim() ?? "",
      visitHeading: headings[0] ?? "Visit",
      contactHeading: headings[1] ?? "Contact",
      directions: footer.actions.find((a) => a.label.startsWith("Directions"))?.label ?? "Directions on Google Maps",
      phoneLine: after(footer, "Line:"),
      reviews: footer.actions.find((a) => a.label.startsWith("Read our reviews"))?.label ?? "Read our reviews on Google",
      pages: col4,
      legal: after(footer, "Legal line:"),
    },
    /** Words for the cookie banner and Cookie settings (components/CookieConsent.tsx); null while SITE.googleAds.id is empty. */
    cookies: cookie ? cookieCopy(cookie, countsOn) : null,
    /** Words for the visitor counts switch; null while COUNTS.visitorCounts is off. */
    counts: countsOn ? countsCopy(section(doc, "visitor-counts")) : null,
  };
}
