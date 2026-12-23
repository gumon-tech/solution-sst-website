// The ad click reference kept in this browser (localStorage), so that a reload, a new tab or a later visit still
// counts for the ad. Written only by lib/clickref.ts, only after Accept; deleted by lib/consent.ts on Reject,
// withdrawal and every load without an Accept. Holds Google's reference, its kind and the arrival time, nothing else.
//
// Shop-neutral. Imports nothing: lib/consent.ts imports this file. Built only while lib/site.ts
// googleAds.clickEndpoint is set. No function here ever throws: blocked storage means nothing is kept.

/** Per-origin, like the consent key. The privacy notice names it. */
const CLICK_STORE_KEY = "ads-click";
/** If the landing address has several, Google's own priority decides. */
export const KINDS = ["gclid", "wbraid", "gbraid"] as const;
export type Kind = (typeof KINDS)[number];
export const CLICK_ID = /^[A-Za-z0-9_-]{20,256}$/;

const DAY_MS = 86_400_000;

export interface AdClick {
  kind: Kind;
  id: string;
  /** Epoch ms of the arrival from the ad. */
  at: number;
}

export function isClickStoreKey(key: string | null): boolean {
  return key === CLICK_STORE_KEY;
}

export function isTooOld(click: AdClick, maxDays: number, now: number = Date.now()): boolean {
  return now - click.at > maxDays * DAY_MS;
}

/** The kept click, or null if there is none, it is not valid or it is older than maxDays. Changes nothing. */
export function peekClick(maxDays: number, now: number = Date.now()): AdClick | null {
  try {
    const s = JSON.parse(window.localStorage.getItem(CLICK_STORE_KEY) ?? "") as Partial<AdClick>;
    const kind = KINDS.find((k) => k === s.kind);
    if (kind && typeof s.id === "string" && CLICK_ID.test(s.id) && typeof s.at === "number" && Number.isFinite(s.at) && s.at - now <= DAY_MS) {
      const click = { kind, id: s.id, at: s.at };
      if (!isTooOld(click, maxDays, now)) return click;
    }
  } catch {
    // not our JSON, or storage blocked
  }
  return null;
}

/** The same, but one that is not valid or too old is deleted. */
export function recallClick(maxDays: number, now: number = Date.now()): AdClick | null {
  const click = peekClick(maxDays, now);
  if (!click && hasStoredClick()) forgetClick();
  return click;
}

/** false if it could not be saved. */
export function rememberClick({ kind, id, at }: AdClick): boolean {
  try {
    window.localStorage.setItem(CLICK_STORE_KEY, JSON.stringify({ kind, id, at }));
    return true;
  } catch {
    return false;
  }
}

export function forgetClick(): void {
  try {
    window.localStorage.removeItem(CLICK_STORE_KEY);
  } catch {
    // storage blocked: nothing to delete
  }
}

/** Something is stored under the key, valid or not. */
export function hasStoredClick(): boolean {
  try {
    return window.localStorage.getItem(CLICK_STORE_KEY) !== null;
  } catch {
    return false;
  }
}
