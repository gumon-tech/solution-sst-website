// Visitor counts: daily totals that show how the website is used, and nothing about who used it.
// Shop-neutral: only the "This shop" block below differs between sites. On by default under the UK
// statistics exception (PECR Schedule A1, paragraph 5), so it may serve one purpose only:
// improving this website. Never advertising.
//
// Rules this file enforces:
// - It never reads or sends anything about an ad, any part of an address after the path, the browser's
//   name, an ID, a time or an order of events. Nothing is stored except the visitor's own off switch.
//   scripts/check-site.mjs fails if this file mentions an ad parameter or reads the full address.
// - Before every request it asks again (allowed()): nothing goes out unless the notice with the current
//   words has been on screen in this page or its Accept is stored, and never after a Reject, with the
//   switch off, with Global Privacy Control, or where storage cannot be read. No request says "off".
// - What happened before that moment is not sent later, except the view of the page the notice appeared on.
// - One request = {"v":1,"site","keys":[1 to 5 of these]}:
//     page:<path>  dev:phone|desktop  src:search|social|other (first page view of a visit only)
//     btn:whatsapp|phone|treatwell|map@<path>  slow:<path>  err:<path>  notice:shown  notice:accept
//   A path that is not lower-case letters, digits, "-" and "/" is not sent. Not found = "/404/".
// Built only while lib/site.ts visitorCounts is on (next.config.mjs reads it).

import { CONSENT_STORAGE_KEY, canReadStorage as storageReadable, otherVersionChoice, readChoice, type Choice } from "@/lib/consent";

// ---- This shop -----------------------------------------------------------------------
/** "" = counting is switched off for this shop: nothing of it is built, and the words about it are not shown. */
const ENDPOINT = process.env.NEXT_PUBLIC_COUNTS_ENDPOINT ?? "";
const SITE_ID = process.env.NEXT_PUBLIC_COUNTS_SITE ?? "";
/** Holds only the time the visitor turned counting off. The privacy notice names it. */
const COUNTS_OFF_KEY = "counts-off";
/** Marks the not-found page (app/not-found.tsx). */
const NOT_FOUND = "[data-not-found]";
// ----------------------------------------------------------------------------------------

type Entry = { path: string; waiting: boolean; failed: boolean };
/** Why nothing is counted now; null = counting is on. "unsaved": turned off, but the browser would not keep it. */
export type CountsOff = "signal" | "storage" | "reject" | "switch" | "unsaved" | null;

/** How long the visitor's off switch is honoured, like the cookie choice. */
export const COUNTS_OFF_DAYS = 182;
/** A page is slow when its largest element (LCP, where the browser reports it) appears later than this. */
const SLOW_MS = 4000;
/** Narrower than this counts as a phone (the width where the site itself changes layout). */
const DESKTOP_PX = 768;
const MAX_KEYS = 5;
const MAX_BODY_BYTES = 512;
const PATH = /^\/[a-z0-9/-]{0,80}$/;
const DAY_MS = 86_400_000;
const CONSENT_KEYS = CONSENT_STORAGE_KEY.slice(0, CONSENT_STORAGE_KEY.indexOf(":") + 1);

const SEARCH = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|yandex|baidu|startpage|qwant|brave)(\.[a-z]{2,6}){1,2}$|googlequicksearchbox$/;
const SOCIAL = /(^|\.)(facebook|instagram|tiktok|twitter|x|youtube|pinterest|linkedin|threads|reddit|whatsapp|messenger|snapchat)\.(com|net)$|^(t\.co|lnkd\.in|youtu\.be|l\.wl\.co)$/;

let started = false;
/** The notice with the current words has been on screen in this page. */
let noticed = false;
/** notice:shown was counted, and its Accept is still to come. */
let asked = false;
let notice: { el: HTMLElement; ask: boolean } | null = null;
/** A Reject that storage does not show under this version's key: not saved, or given in a tab with other words. */
let rejected = false;
/** Turned off, but the browser would not keep it: off until the page is loaded again. */
let offHere = false;
let view: Entry | null = null;
/** The kind of site this visit came from; only the first page view of a page load may send it. */
let source: string | null = null;
let speedWatched = false;
let openedHidden = false;
const listeners = new Set<() => void>();

// ---- may it count? ------------------------------------------------------------------

function switchedOff(now: number = Date.now()): boolean {
  try {
    const raw = window.localStorage.getItem(COUNTS_OFF_KEY);
    if (raw === null) return false;
    const at = Number(raw);
    // Anything we cannot read as a time still means off.
    return !(at > 0) || now - at <= COUNTS_OFF_DAYS * DAY_MS;
  } catch {
    return true;
  }
}

/** Read fresh every time. */
export function countsOff(): CountsOff {
  if ((navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true) return "signal";
  if (!storageReadable()) return "storage";
  if (rejected || readChoice() === "denied") return "reject";
  if (offHere) return "unsaved";
  return switchedOff() ? "switch" : null;
}

function allowed(): boolean {
  return ENDPOINT !== "" && countsOff() === null && (noticed || readChoice() === "granted");
}

/** Never delays anything, never retries, ignores the answer. cors mode: with no-cors the browser would send Origin "null". */
function send(keys: string[]): void {
  if (!keys.length || keys.length > MAX_KEYS || !allowed()) return;
  const body = JSON.stringify({ v: 1, site: SITE_ID, keys });
  if (body.length > MAX_BODY_BYTES) return;
  try {
    void fetch(ENDPOINT, {
      method: "POST",
      mode: "cors",
      keepalive: true,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "text/plain" },
      body,
    }).catch(() => {});
  } catch {
    // never let counting get in the way of the page
  }
}

// ---- what is counted --------------------------------------------------------------------

/** Read from the referring host only. A direct visit, a reload, Back and this site itself give none. */
function readSource(): string | null {
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (!document.referrer || (nav && nav.type !== "navigate")) return null;
    const host = new URL(document.referrer).hostname.replace(/^www\./, "");
    if (host === window.location.hostname.replace(/^www\./, "")) return null;
    return SEARCH.test(host) ? "search" : SOCIAL.test(host) ? "social" : "other";
  } catch {
    return null;
  }
}

/** Sends what is waiting: the page view, once it may be counted, and the notice having appeared. */
function flush(): void {
  // A tab opened in the background has shown nothing yet.
  if (document.visibilityState !== "visible") return;
  const keys: string[] = [];
  if (view?.waiting && countsOff() !== null) {
    // Off when the page was opened: it stays uncounted, whatever is chosen later.
    view.waiting = false;
    source = null;
  }
  const n = notice;
  notice = null;
  if (n?.el.getClientRects().length) {
    noticed = true;
    if (n.ask && !asked) {
      asked = true;
      keys.push("notice:shown");
    }
  }
  if (view?.waiting && allowed()) {
    view.waiting = false;
    keys.push(`page:${view.path}`, `dev:${window.innerWidth < DESKTOP_PX ? "phone" : "desktop"}`);
    if (source) keys.push(`src:${source}`);
    if (view.failed) keys.push(`err:${view.path}`);
    source = null;
    watchSpeed(view.path);
  }
  send(keys);
}

/** Only for the page the browser loaded, not for in-site page changes. */
function watchSpeed(path: string): void {
  if (speedWatched || openedHidden) return;
  speedWatched = true;
  try {
    const po = new PerformanceObserver((list) => {
      if (!list.getEntries().some((e) => e.startTime > SLOW_MS)) return;
      po.disconnect();
      send([`slow:${path}`]);
    });
    // Before a first notice nothing may be counted, so what the browser saw before it is not asked for.
    po.observe({ type: "largest-contentful-paint", buffered: !noticed });
  } catch {
    // not reported by this browser
  }
}

function buttonKind(a: HTMLElement): string | null {
  if (a.dataset.count) return a.dataset.count;
  if (!(a instanceof HTMLAnchorElement)) return null;
  if (a.protocol === "tel:") return "phone";
  const host = a.hostname.replace(/^www\./, "");
  // A bare wa.me/?text= link shares the page with the visitor's own contacts: not a message to the shop.
  if (host === "wa.me") return a.pathname.length > 1 ? "whatsapp" : null;
  if (/(^|\.)treatwell\.co\.uk$/.test(host)) return "treatwell";
  if (/^maps\.(google\.|app\.goo\.gl$)/.test(host) || (/^google\./.test(host) && a.pathname.startsWith("/maps"))) return "map";
  return null;
}

function onPress(e: MouseEvent): void {
  if (!view || (e.type === "auxclick" && e.button !== 1)) return;
  const el = (e.target as Element | null)?.closest?.<HTMLElement>("a[href], [data-count]");
  const kind = el ? buttonKind(el) : null;
  if (kind) send([`btn:${kind}@${view.path}`]);
}

/** Uncaught errors of the site's own scripts, at most one per page view; the message is not read. */
function onError(e: ErrorEvent): void {
  if (!view || view.waiting || view.failed || !e.filename?.startsWith(`${window.location.origin}/`)) return;
  view.failed = true;
  send([`err:${view.path}`]);
}

// ---- called by the site ------------------------------------------------------------------

function changed(): void {
  listeners.forEach((fn) => fn());
}

function start(): void {
  started = true;
  openedHidden = document.visibilityState !== "visible";
  source = readSource();
  try {
    // An off switch past its days is over: delete it.
    if (!switchedOff()) window.localStorage.removeItem(COUNTS_OFF_KEY);
  } catch {
    // storage blocked: nothing is counted
  }
  document.addEventListener("click", onPress, true);
  document.addEventListener("auxclick", onPress, true);
  window.addEventListener("error", onError);
  document.addEventListener("visibilitychange", flush);
  window.addEventListener("storage", (e) => {
    // A Reject in a tab that still shows other words stops this one too.
    if (e.key === CONSENT_STORAGE_KEY && readChoice()) rejected = false; // the stored answer is the latest
    else if (e.key?.startsWith(CONSENT_KEYS) && otherVersionChoice() === "denied") rejected = true;
    changed();
  });
  // A page brought back by Back got no storage events while it was away.
  window.addEventListener("pageshow", (e) => {
    if (e.persisted && otherVersionChoice() === "denied") rejected = true;
    changed();
  });
}

/** Every page the visit reaches. Counted now if it may be, else when the notice has appeared on it. */
export function countPage(pathname: string): void {
  if (!ENDPOINT) return;
  if (!started) start();
  else {
    source = null;
    speedWatched = true;
  }
  // The not-found page is served at whatever address was typed: never send that.
  const missing = document.querySelector(NOT_FOUND) !== null;
  const path = missing ? "/404/" : pathname.replace(/\/*$/, "/");
  view = PATH.test(path) ? { path, waiting: true, failed: missing } : null;
  flush();
}

/** The element that carries the wording about counts is on the page. ask: the notice is asking, not reopened from Cookie settings. */
export function noticeShown(el: HTMLElement | null, ask: boolean): void {
  if (!ENDPOINT || !el) return;
  notice = { el, ask };
  flush();
}

/** Right after the choice was written (or could not be). A Reject is never counted. */
export function noticeAnswered(choice: Choice): void {
  if (!ENDPOINT) return;
  rejected = choice === "denied";
  if (choice === "granted" && asked) send(["notice:accept"]);
  asked = false;
  changed();
}

export function setCounts(on: boolean): void {
  offHere = !on;
  if (view) view.waiting = false;
  try {
    if (on) window.localStorage.removeItem(COUNTS_OFF_KEY);
    else {
      window.localStorage.setItem(COUNTS_OFF_KEY, String(Date.now()));
      if (switchedOff()) offHere = false;
    }
  } catch {
    // not saved: off in this page only
  }
  changed();
}

/** For the switch: runs when the answer of countsOff() may have changed, in this tab or another. Returns the undo. */
export function onCountsChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
