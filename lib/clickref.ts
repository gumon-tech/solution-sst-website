// Ad click reference ("option B" of the full-loop design, Appendix A). On a visit that landed from a Google ad
// with gclid, gbraid or wbraid, or a later one within keepDays, and only while the visitor has accepted on the
// cookie banner, every WhatsApp message ends [web-AD-<code>] instead of [web-AD], and a WhatsApp press posts the code and Google's click
// reference to this shop's own bot, which uses them to report bookings from the ad to Google Ads.
//
// Shop-neutral (copied to the other shop sites): the endpoint, the site id, the consent text version and the ad
// tag come from the caller (components/AdSource.tsx, from lib/site.ts and content/_shared.md through
// next.config.mjs). Loaded only by AdSource, only on an ad visit or when a click is stored, and built only while
// lib/site.ts googleAds.clickEndpoint is set.
//
// Rules this file enforces:
// - No code is shown and nothing is sent unless consent holds (the stored choice is Accept, read fresh through
//   lib/consent.ts under the key for the current banner text version; Accept is measurement only) and there is
//   a valid click reference (lib/clickstore.ts), from the landing address or kept from an earlier one.
// - After Accept the click reference and its arrival time are kept in localStorage (lib/clickstore.ts), at most
//   keepDays from the arrival; a newer ad click replaces them. The code lives only in this module's memory.
// - Reject or withdrawal: the kept click and the code are dropped, every button goes back at once to [web-AD] on
//   an ad visit or to its own tag on a later one, nothing more is sent.
// - At most one POST per code per page load, on a WhatsApp press, to the one configured endpoint. It never
//   delays, blocks or waits for anything, and the response is not read.

import { CLICK_ID, KINDS, forgetClick, isClickStoreKey, isTooOld, peekClick, recallClick, rememberClick, type AdClick } from "@/lib/clickstore";
import { CONSENT_STORAGE_KEY, otherVersionChoice, readChoice, readChoiceTime } from "@/lib/consent";
import { bannerRuns } from "@/lib/consent-open";
import { landingUrl } from "@/lib/landing";

export interface ClickRefConfig {
  /** This shop's own bot route (lib/site.ts googleAds.clickEndpoint). */
  endpoint: string;
  /** This shop's id, equal to the bot's SHOP_ID: sent as "site" and mixed into the code. */
  site: string;
  /** Version of the banner and notice words the visitor accepted (scripts/lib/consent-version.mjs). */
  cv: string;
  /** The tag every button gets on an ad visit ("AD"). */
  adTag: string;
  /** How long a click is kept and used, in days from the arrival (lib/site.ts googleAds.clickKeepDays). */
  keepDays: number;
  /** This visit's own landing address was an ad's: without a code the buttons say [web-AD], not their own tag. */
  adVisit: boolean;
}

/** Fired on window by lib/consent.ts writeChoice right after a choice is written in this page. */
const CONSENT_CHANGE_EVENT = "ads-consent:change";
/** 27 characters: no vowels, no 0 1 I L O. The bot's parser: [2-9BCDFGHJKMNPQRSTVWXZ]{8}. */
export const CODE_ALPHABET = "23456789BCDFGHJKMNPQRSTVWXZ";
const CODE_LENGTH = 8;
const SURFACE = /^[A-Z]{1,2}$/;
const MAX_BODY_BYTES = 768;
/** The source tag at the end of a message, with or without a code: " [web-X]" or " [web-X-<code>]", X in group 1. */
const TAG_END = new RegExp(` \\[web-([A-Z]{1,2})(?:-[${CODE_ALPHABET}]{${CODE_LENGTH}})?\\]$`);
/**
 * What Accept grants for advertising user data (lib/consent.ts GRANTED: measurement only, no remarketing).
 * Sent with each click reference so the bot can pass it on with the upload.
 */
const CONSENT = { ad_user_data: "granted", ad_personalization: "denied" } as const;

/**
 * The code for one ad click: SHA-256 of "clickref-v1|<site>|<kind>|<id>" (UTF-8); character i (0..7) is
 * CODE_ALPHABET[digest byte i mod 27]. Same click, same code, in every tab and on every press.
 */
export async function deriveCode(site: string, kind: string, id: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`clickref-v1|${site}|${kind}|${id}`)));
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[digest[i] % CODE_ALPHABET.length];
  return code;
}

/**
 * Consent holds while the stored choice is Accept: the same test the banner uses to load the tag
 * (components/AdsConsentBanner.tsx), so lib/consent.ts needs no change. An Accept that could not be saved
 * loads nothing there and counts as no consent here. Nor does an Accept count while no banner runs (it crashed):
 * then it could not be taken back. Read fresh every time it matters.
 */
function consented(): boolean {
  return bannerRuns() && readChoice() === "granted";
}

let cfg: ClickRefConfig | null = null;
/** The click in this page's landing address; undefined until read, null if there is none, "invalid" if malformed. */
let own: AdClick | "invalid" | null | undefined;
/** The click in use, own or kept from an earlier visit. Set only while consent holds. */
let click: AdClick | null = null;
/** The code of `click`. Set only while consent holds and the code is ready. */
let code: string | null = null;
/** Codes already posted in this page load. */
const sent = new Set<string>();

function ownClick(): AdClick | "invalid" | null {
  if (own !== undefined) return own;
  own = null;
  try {
    const p = new URL(landingUrl()).searchParams;
    for (const kind of KINDS) {
      const id = p.get(kind);
      if (id === null) continue;
      own = CLICK_ID.test(id) ? { kind, id, at: landedAt() } : "invalid";
      break;
    }
  } catch {
    // no readable landing address: no click reference
  }
  return own;
}

function sameClick(a: AdClick, b: AdClick): boolean {
  return a.kind === b.kind && a.id === b.id;
}

/** This page load is an old address opened again (reload, back, restored tab), not a new arrival. */
function isRevisit(): boolean {
  try {
    const type = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
    return type === "reload" || type === "back_forward";
  } catch {
    return false;
  }
}

/** The click to use, own or kept, storing the own one if it is the newer. Call only while consent holds. */
function resolveClick({ keepDays, adVisit }: ClickRefConfig): AdClick | null {
  const stored = recallClick(keepDays);
  const o = ownClick();
  // A malformed reference is a new ad click that cannot be named: an older one must not stand in for it.
  if (o === "invalid") return null;
  // Nor for an ad visit that names no click at all (utm only).
  if (!o) return adVisit ? null : stored;
  if (isTooOld(o, keepDays)) return stored;
  // The same click keeps its first time (a reload does not extend it), and an old tab never replaces a newer click.
  if (stored && (sameClick(stored, o) || stored.at >= o.at || isRevisit())) return stored;
  // An old tab reloaded after its click was deleted must not start the days again. An Accept given in this page
  // is the exception: the visitor has only now agreed to keep it.
  if (!stored && isRevisit() && (readChoiceTime() ?? 0) < landedAt()) return null;
  // If this fails the click still works from memory in this page.
  rememberClick(o);
  return o;
}

/** Consent holds and the click in use is not past keepDays: checked at the press, for tabs left open. */
function usable(): boolean {
  return cfg !== null && click !== null && !isTooOld(click, cfg.keepDays) && consented();
}

function setCode(next: string | null): void {
  if (next === code) return;
  code = next;
  retagAll();
}

/** On start and on every change of consent or of the kept click: code on while consent holds, off at once otherwise. */
function update(): void {
  if (!cfg) return;
  const held = consented();
  // Not while an Accept stands. One given to other words: this tab is out of date, and the click is that Accept's to
  // keep. One given to these words: only the banner is missing here.
  if (!held && readChoice() !== "granted" && otherVersionChoice() !== "granted") forgetClick();
  setClick(held ? resolveClick(cfg) : null);
}

/**
 * The kept click changed in another tab: follow it, and never write or delete here. Two tabs answering each other's
 * writes would go on for ever (seen with two versions of this site open).
 */
function followStoredClick(): void {
  if (!cfg) return;
  const stored = consented() ? peekClick(cfg.keepDays) : null;
  const o = ownClick();
  if (!stored || o === "invalid" || (!o && cfg.adVisit)) setClick(null);
  else setClick(o && !isTooOld(o, cfg.keepDays) && o.at > stored.at && !sameClick(o, stored) && !isRevisit() ? o : stored);
}

function setClick(c: AdClick | null): void {
  if (!cfg) return;
  const same = c !== null && click !== null && sameClick(click, c);
  click = c;
  if (same && code) return;
  setCode(null);
  if (!c) return;
  deriveCode(cfg.site, c.kind, c.id)
    .then((v) => {
      if (click === c && consented()) setCode(v);
    })
    .catch(() => {
      // no Web Crypto (not a secure context): the buttons stay as they were and nothing is sent
    });
}

function waText(a: HTMLAnchorElement): { u: URL; text: string } | null {
  try {
    const u = new URL(a.href);
    if (u.hostname !== "wa.me") return null;
    const text = u.searchParams.get("text");
    return text ? { u, text } : null;
  } catch {
    return null;
  }
}

/** Any tag -> [web-AD-<code>] while there is a code; otherwise [web-AD] on an ad visit, the button's own tag on others. */
function retag(a: HTMLAnchorElement): void {
  if (!cfg) return;
  const w = waText(a);
  const m = w && TAG_END.exec(w.text);
  if (!w || !m) return;
  // The button's own tag, sent as "surface" (components/AdSource.tsx records it too). A visible tag other than
  // the ad tag is always the button's own, so it wins over anything recorded before.
  if (m[1] !== cfg.adTag) a.dataset.waTag = m[1];
  const plainTag = cfg.adVisit ? cfg.adTag : (a.dataset.waTag ?? cfg.adTag);
  const next = w.text.replace(TAG_END, ` [web-${code ? `${cfg.adTag}-${code}` : plainTag}]`);
  if (next === w.text) return;
  // Same encoding as buildWhatsAppLink (encodeURIComponent, not form encoding).
  a.href = `https://wa.me${w.u.pathname}?text=${encodeURIComponent(next)}`;
}

function retagAll(): void {
  document.querySelectorAll<HTMLAnchorElement>('a[href^="https://wa.me/"]').forEach(retag);
}

/** Epoch ms of this visit's first page load (in-site page changes keep the document, so this does not move). */
function landedAt(): number {
  const t = typeof performance !== "undefined" ? performance.timeOrigin : NaN;
  return Number.isFinite(t) ? Math.round(t) : Date.now();
}

/** A press on a WhatsApp button whose message carries the current code: one POST per code per page load. */
function send(a: HTMLAnchorElement): void {
  const c = click;
  const k = code;
  if (!cfg || !c || !k || sent.has(k) || !usable()) return;
  const w = waText(a);
  if (!w || !w.text.endsWith(` [web-${cfg.adTag}-${k}]`)) return;
  // Unknown surface: send nothing rather than a guess.
  const surface = a.dataset.waTag ?? "";
  if (!SURFACE.test(surface)) return;
  const body = JSON.stringify({ v: 1, site: cfg.site, code: k, kind: c.kind, id: c.id, surface, landed: c.at, consent: CONSENT, cv: cfg.cv });
  if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) return;
  sent.add(k);
  try {
    // text/plain keeps it a simple request (no preflight); keepalive lets it finish after the jump to WhatsApp.
    void fetch(cfg.endpoint, { method: "POST", keepalive: true, credentials: "omit", headers: { "Content-Type": "text/plain" }, body }).catch(() => {});
  } catch {
    // never let this get in the way of the click
  }
}

// Capture phase, registered after AdSource's own listener, so it sees the [web-AD] rewrite and adds the code
// before the browser follows the link. Buttons that appear later (menus, dialogs) are caught here. A code whose
// consent or time ran out while the tab was open is dropped first.
function onActivateCapture(e: Event): void {
  const a = (e.target as Element | null)?.closest?.("a");
  if (!(a instanceof HTMLAnchorElement)) return;
  if (code && !usable()) update();
  retag(a);
}

// Bubble phase, after every rewrite: reads the tag actually sent. Never prevents or delays the navigation.
function onPress(e: MouseEvent): void {
  if (e.type === "auxclick" && e.button !== 1) return;
  const a = (e.target as Element | null)?.closest?.("a");
  if (a instanceof HTMLAnchorElement) send(a);
}

// A choice in this page (lib/consent.ts writeChoice) fires CONSENT_CHANGE_EVENT; one made in another tab arrives
// as a storage event, and so does a newer ad click there.
function onStorage(e: StorageEvent): void {
  if (e.key === CONSENT_STORAGE_KEY || e.key === null) update();
  else if (isClickStoreKey(e.key)) followStoredClick();
}

// A page brought back from the back/forward cache got no storage events while it was away.
function onPageShow(e: PageTransitionEvent): void {
  if (e.persisted) update();
}

/**
 * Called by AdSource on every page of an ad visit, after its own [web-AD] rewrite, and on other visits while a
 * click is stored. Starts the listeners once there is a valid click in the landing address, or on another visit a kept
 * one and consent; until then it does nothing and may be called again. Every later call rewrites the buttons on the page.
 */
export function startClickRef(config: ClickRefConfig): void {
  if (!cfg) {
    if (!config.endpoint || !config.site || !config.cv || !(config.keepDays > 0)) return;
    // Read first, so a kept click past its time is deleted whatever this address holds.
    const stored = consented() ? recallClick(config.keepDays) : null;
    const o = ownClick();
    if (o === "invalid" || !(o ?? (config.adVisit ? null : stored))) return;
    cfg = config;
    document.addEventListener("click", onActivateCapture, true);
    document.addEventListener("auxclick", onActivateCapture, true);
    document.addEventListener("contextmenu", onActivateCapture, true);
    document.addEventListener("click", onPress);
    document.addEventListener("auxclick", onPress);
    window.addEventListener(CONSENT_CHANGE_EVENT, update);
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onPageShow);
    update();
  }
  retagAll();
}
