// Consent-gated Google Ads tag (gtag.js) with Google Consent Mode v2, basic
// implementation. Shop-neutral on purpose (reused on other shop sites): every
// shop-specific value (Ads id, conversion label, wording) comes from the caller.
//
// Rules this file enforces:
// - Nothing Google-related runs and nothing is requested from Google until
//   grant() is called (a visitor's Accept, now or stored from an earlier visit).
// - The first command ever pushed to dataLayer is the consent default (all
//   denied); gtag.js is requested only after the consent update to granted.
// - Accept means measurement only: ad_storage and ad_user_data are granted;
//   ad_personalization (remarketing) and analytics_storage stay denied.
// - deny() sets everything back to denied, stops conversion events and deletes
//   the Google Ads cookies (and _gcl_ storage) on this domain and its parents,
//   and the kept ad click reference (lib/clickstore.ts) where that is built.
// - Every access to localStorage is wrapped: if storage fails, there is no
//   stored choice, and a choice that cannot be saved loads nothing.

import { forgetClick } from "@/lib/clickstore";

export type Choice = "granted" | "denied";

/**
 * Per-origin, so the same key is safe on every shop's own domain. Bump the version to ask everyone again.
 * With the ad click reference on (lib/clickref.ts), the key carries the consent text version instead
 * (NEXT_PUBLIC_CONSENT_VERSION, from scripts/lib/consent-version.mjs), so an Accept counts only for the words it was given to.
 */
export const CONSENT_STORAGE_KEY = process.env.NEXT_PUBLIC_CONSENT_VERSION ? `ads-consent:${process.env.NEXT_PUBLIC_CONSENT_VERSION}` : "ads-consent:v1";
/** How long a choice is remembered; after this the banner asks again. Keep the privacy notice in step. */
export const CONSENT_MAX_AGE_DAYS = 182;
/** Google Ads tag ids look like AW-123456789. The same rule is in next.config.mjs and scripts/check-site.mjs. */
export const ADS_ID = /^AW-\d+$/;
/** Ad click references Google adds to a landing address. */
const CLICK_IDS = ["gclid", "gbraid", "wbraid"];

const DAY_MS = 86_400_000;
const AD_KEY = /^(_gcl_|_gac_)/;

const DENIED = {
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  analytics_storage: "denied",
} as const;
// Measurement only (the banner and the privacy notice say so). For remarketing, ad_personalization would be
// "granted" here, and the banner text and the privacy notice would have to say that Google uses it for ads.
const GRANTED = {
  ad_storage: "granted",
  ad_user_data: "granted",
  ad_personalization: "denied",
  analytics_storage: "denied",
} as const;

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

// ---- stored choice ------------------------------------------------------------

function readStored(now: number, key: string = CONSENT_STORAGE_KEY): { choice: Choice; at: number } | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const s = JSON.parse(raw) as { choice?: unknown; at?: unknown };
    if (s.choice !== "granted" && s.choice !== "denied") return null;
    if (typeof s.at !== "number" || !Number.isFinite(s.at)) return null;
    if (now - s.at > CONSENT_MAX_AGE_DAYS * DAY_MS || s.at - now > DAY_MS) return null;
    return { choice: s.choice, at: s.at };
  } catch {
    return null;
  }
}

export function readChoice(now: number = Date.now()): Choice | null {
  return readStored(now)?.choice ?? null;
}

/** When the stored choice was made (epoch ms), or null if there is none. */
export function readChoiceTime(now: number = Date.now()): number | null {
  return readStored(now)?.at ?? null;
}

/**
 * A choice stored under another version of the words (another tab runs an older or newer build): "granted" if any of
 * them is an Accept. It never counts as this version's choice; it only says that what an Accept left is not ours to delete.
 */
export function otherVersionChoice(now: number = Date.now()): Choice | null {
  let found: Choice | null = null;
  try {
    const store = window.localStorage;
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (!k || !k.startsWith("ads-consent:") || k === CONSENT_STORAGE_KEY) continue;
      const c = readStored(now, k)?.choice;
      if (c === "granted") return c;
      found = c ?? found;
    }
  } catch {
    // storage blocked: none
  }
  return found;
}

/**
 * A Reject given to another version of the words, within its days. It is not this version's choice, so the
 * notice asks again, but nothing is counted (lib/counts.ts) until there is a new answer.
 */
export function earlierReject(now: number = Date.now()): boolean {
  return otherKeys().some((k) => readStored(now, k)?.choice === "denied");
}

/** The visitor turned counts back on without answering the notice: that Reject is over. */
export function dropEarlierReject(): void {
  otherKeys()
    .filter((k) => readStored(Date.now(), k)?.choice === "denied")
    .forEach((k) => window.localStorage.removeItem(k));
}

/** At page load: entries under another version of the words that are past their days, or unreadable, go. */
export function dropExpiredChoices(): void {
  for (const k of otherKeys()) if (!readStored(Date.now(), k)) window.localStorage.removeItem(k);
}

/** Every key that holds a choice under another version of the words. Empty if storage is blocked. */
function otherKeys(): string[] {
  try {
    return Object.keys(window.localStorage).filter((k) => k.startsWith("ads-consent:") && k !== CONSENT_STORAGE_KEY);
  } catch {
    return [];
  }
}

/** false where this browser blocks localStorage: no choice can ever be read back, so nothing may insist on one. */
export function canReadStorage(): boolean {
  try {
    window.localStorage.getItem(CONSENT_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** true only if the choice was saved and reads back the same. */
export function writeChoice(choice: Choice): boolean {
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ choice, at: Date.now() }));
  } catch {
    // A Reject that cannot be saved must not leave an earlier Accept standing. Removed only now, not before the
    // write: other tabs would see a moment without a choice and delete the kept ad click on a repeated Accept.
    try {
      window.localStorage.removeItem(CONSENT_STORAGE_KEY);
    } catch {
      // storage blocked: nothing stored
    }
  }
  const saved = readChoice() === choice;
  if (process.env.NEXT_PUBLIC_CLICK_REF_ENDPOINT) choiceWritten(choice === "denied" && !saved);
  return saved;
}

// ---- ad click reference (lib/clickref.ts) ------------------------------------------
// Built only while NEXT_PUBLIC_CLICK_REF_ENDPOINT is set; otherwise the call above is dropped at build time.

/** Deletes choices stored under any other ads-consent:* key (older text versions; keepReject: but not a Reject), then tells lib/clickref.ts. */
function choiceWritten(keepReject: boolean): void {
  for (const k of otherKeys()) {
    if (!keepReject || readStored(Date.now(), k)?.choice !== "denied") window.localStorage.removeItem(k);
  }
  try {
    // "ads-consent:change" on window, so lib/clickref.ts follows Accept and Reject in this page at once.
    window.dispatchEvent(new Event("ads-consent:change"));
  } catch {
    // never let this get in the way of the choice itself
  }
}

// ---- gtag ------------------------------------------------------------------------

let started = false; // dataLayer exists and the consent default is in it
let loaded = false; // gtag.js was requested in this page
let granted = false; // the visitor's current answer in this page

// The standard gtag snippet: gtag.js reads `arguments` objects from dataLayer, not arrays.
function gtag(..._args: unknown[]): void {
  void _args;
  window.dataLayer = window.dataLayer || [];
  // eslint-disable-next-line prefer-rest-params
  window.dataLayer.push(arguments);
}

function start(): void {
  if (started) return;
  started = true;
  gtag("consent", "default", DENIED);
}

export function isValidAdsId(id: string): boolean {
  return ADS_ID.test(id);
}

/**
 * Accept: consent update to granted, then (once per page) request gtag.js and configure the Ads account.
 * landingUrl: the address the visit opened on; passed as page_location when it carries an ad click
 * reference, so an Accept given after an in-site page change still links the ad click.
 */
export function grant(adsId: string, landingUrl?: string): void {
  if (!isValidAdsId(adsId)) return;
  start();
  gtag("consent", "update", GRANTED);
  granted = true;
  if (loaded) return;
  loaded = true;
  gtag("js", new Date());
  const page = landingUrl && hasClickId(landingUrl) ? landingUrl : null;
  if (page) gtag("config", adsId, { page_location: page });
  else gtag("config", adsId);
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(adsId)}`;
  try {
    document.head.appendChild(s);
  } catch (e) {
    // No tag: consent does not stay granted by a half-done start.
    deny(false);
    throw e;
  }
}

/** Reject or withdraw: consent back to denied (if the tag ever started here), no more events, delete the Ads cookies (unless clear is false). */
export function deny(clear: boolean = true): void {
  granted = false;
  if (started) gtag("consent", "update", DENIED);
  if (clear) clearAdStorage();
}

function hasClickId(url: string): boolean {
  try {
    const p = new URL(url).searchParams;
    return CLICK_IDS.some((k) => p.has(k));
  } catch {
    return false;
  }
}

/** One conversion, only while the visitor has accepted. Never throws, never waits. */
export function sendConversion(sendTo: string, params: Record<string, string | number>): void {
  if (!granted || !loaded) return;
  try {
    gtag("event", "conversion", { ...params, send_to: sendTo, transport_type: "beacon" });
  } catch {
    // never let measurement get in the way of the click
  }
}

/** Deletes _gcl_* and _gac_* cookies on this host and every parent domain, _gcl_* keys in web storage, and the kept ad click. */
export function clearAdStorage(): void {
  if (process.env.NEXT_PUBLIC_CLICK_REF_ENDPOINT) forgetClick();
  try {
    const names = document.cookie
      .split(";")
      .map((c) => c.split("=")[0].trim())
      .filter((n) => AD_KEY.test(n));
    if (names.length) {
      const parts = window.location.hostname.split(".");
      const domains = [""];
      for (let i = 0; i < parts.length - 1; i++) domains.push(parts.slice(i).join("."));
      for (const n of new Set(names)) {
        for (const d of domains) {
          document.cookie = `${n}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=/${d ? `; domain=${d}` : ""}`;
        }
      }
    }
  } catch {
    // cookies blocked: nothing to delete
  }
  for (const area of ["localStorage", "sessionStorage"] as const) {
    try {
      const store = window[area];
      const keys: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (k && AD_KEY.test(k)) keys.push(k);
      }
      keys.forEach((k) => store.removeItem(k));
    } catch {
      // storage blocked: nothing to delete
    }
  }
}

/** The source tag of a wa.me link as it is now (after any rewrite): "" if it has none, null if it is not a WhatsApp link. */
export function whatsAppSourceTag(a: HTMLAnchorElement, tagAtEnd: RegExp): string | null {
  try {
    const u = new URL(a.href);
    if (u.hostname !== "wa.me") return null;
    return tagAtEnd.exec(u.searchParams.get("text") ?? "")?.[1] ?? "";
  } catch {
    return null;
  }
}
