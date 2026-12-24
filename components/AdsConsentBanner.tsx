"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  CONSENT_STORAGE_KEY,
  canReadStorage,
  deny,
  dropExpiredChoices,
  grant,
  otherVersionChoice,
  readChoice,
  sendConversion,
  whatsAppSourceTag,
  writeChoice,
  type Choice,
} from "@/lib/consent";
import { onOpenCookieSettings } from "@/lib/consent-open";
import { countPage, noticeAnswered, noticeOpened } from "@/lib/counts";
import { landingUrl } from "@/lib/landing";
import { watchScroll } from "@/lib/scroll-more";
import { TAG_AT_END } from "@/lib/whatsapp";
import { CountsSwitch } from "./CountsSwitch";
import css from "./AdsConsentBanner.module.css";

/** The visitor counts switch, in this chunk (components/CookieConsent.tsx loads it). null while visitor counts are off: then it is not built. */
export const CountsControl = process.env.NEXT_PUBLIC_COUNTS_ENDPOINT ? CountsSwitch : null;

/**
 * Cookie banner + consent-gated Google Ads tag + WhatsApp conversion hook, in one client island.
 * Shop-neutral: the Ads id, the conversion label, every word and the button/link classes come in
 * as props. Logic and storage rules: lib/consent.ts. Look: AdsConsentBanner.module.css.
 * Two layouts (the caller's `layout`): "modal", a box over the page that waits for Accept or Reject, and
 * "bar", at the bottom, which can be left unanswered. The bar is always used on the page the banner links to and on
 * barPaths (so they can be read before choosing), when storage cannot be read (the box would come back on every page) and
 * when <dialog> does not work: nobody may be locked out. Ignoring either is never a choice.
 * Use it through <AdsConsent> in components/CookieConsent.tsx (lazy, and not built at all while the
 * Ads id is empty); <CookieSettingsButton> from the same file reopens it.
 */
export interface AdsConsentText {
  /** Short heading, also the accessible name of the banner region. */
  title: string;
  /** A few plain sentences. */
  body: string;
  privacyLabel: string;
  privacyHref: string;
  accept: string;
  reject: string;
  /** Shown when the banner is reopened after a choice. */
  nowAccepted: string;
  nowRejected: string;
  /** Visitor counts (lib/counts.ts): on by default, so they are described apart from what Accept allows. */
  counts?: { body: string; linkLabel: string; linkHref: string };
}

export interface AdsConsentProps {
  adsId: string;
  conversionLabel: string;
  /** Optional value and ISO currency sent with each conversion. */
  conversionValue?: number;
  currency?: string;
  text: AdsConsentText;
  layout: "modal" | "bar";
  /** Pages that always get the bar, besides the one the banner links to (text people may need before choosing). */
  barPaths?: string[];
  /** The site's own classes, so the banner looks like the rest of the site. The same size; only the colours differ, and Reject must not look disabled. */
  acceptClassName?: string;
  rejectClassName?: string;
  linkClassName?: string;
}

const samePath = (a: string, b: string) => a.replace(/\/+$/, "") === b.replace(/\/+$/, "");

function canShowModal(): boolean {
  return typeof HTMLDialogElement !== "undefined" && typeof HTMLDialogElement.prototype.showModal === "function";
}

/** Stops page scrolling without a sideways jump where the scrollbar takes up room. Returns the release. */
function lockScroll(): () => void {
  const root = document.documentElement;
  const body = document.body;
  const before = { overflow: root.style.overflow, gutter: root.style.scrollbarGutter, padding: body.style.paddingRight };
  const bar = window.innerWidth - root.clientWidth;
  if (bar > 0) {
    if (CSS.supports("scrollbar-gutter", "stable")) root.style.scrollbarGutter = "stable";
    else body.style.paddingRight = `${bar}px`;
  }
  root.style.overflow = "hidden";
  return () => {
    root.style.overflow = before.overflow;
    root.style.scrollbarGutter = before.gutter;
    body.style.paddingRight = before.padding;
  };
}

/**
 * The "modal" layout: a native <dialog> in the top layer, so the page behind it is inert. Only unmounting closes it.
 * onDismiss is set when a choice already stands: then Escape (or Back on Android) may close it.
 */
function ConsentModal({ titleId, bodyId, onDismiss, onFail, children }: { titleId: string; bodyId: string; onDismiss: (() => void) | null; onFail: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const dismiss = useRef(onDismiss);
  const fail = useRef(onFail);
  useLayoutEffect(() => {
    dismiss.current = onDismiss;
    fail.current = onFail;
    ref.current?.setAttribute("closedby", onDismiss ? "closerequest" : "none");
  });

  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    const show = () => {
      try {
        if (!d.open) d.showModal();
        // On the box itself, not on Accept: no answer is suggested, and a screen reader starts at the title.
        d.focus({ preventScroll: true });
      } catch {
        fail.current();
      }
    };
    const onCancel = (e: Event) => {
      e.preventDefault();
      dismiss.current?.();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel(e);
    };
    // Browsers without closedby let a second Escape through whatever the page says: open it again.
    const onClose = () => {
      if (d.isConnected) show();
    };
    const unlock = lockScroll();
    d.addEventListener("cancel", onCancel);
    d.addEventListener("close", onClose);
    document.addEventListener("keydown", onKey, true);
    show();
    return () => {
      d.removeEventListener("cancel", onCancel);
      d.removeEventListener("close", onClose);
      document.removeEventListener("keydown", onKey, true);
      if (d.open) d.close();
      unlock();
    };
  }, []);

  return (
    <dialog ref={ref} aria-labelledby={titleId} aria-describedby={bodyId} tabIndex={-1} className={`${css.banner} ${css.modal}`}>
      {children}
    </dialog>
  );
}

export function AdsConsentBanner({ adsId, conversionLabel, conversionValue, currency, text, layout, barPaths = [], acceptClassName = "", rejectClassName = "", linkClassName = "" }: AdsConsentProps) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<Choice | null>(null);
  const [reopened, setReopened] = useState(false);
  const [modalFailed, setModalFailed] = useState(false);
  const pathname = usePathname();
  const accepted = useRef(false);
  /** A choice was made in this page, saved or not: do not ask again in it. */
  const answered = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const region = useRef<HTMLElement | null>(null);
  const words = useRef<HTMLDivElement | null>(null);
  const countsWords = useRef<HTMLParagraphElement | null>(null);
  const titleId = useId();
  const bodyId = useId();

  const onPolicyPage = [text.privacyHref, ...barPaths].some((p) => samePath(pathname, p));
  const modal = open && layout === "modal" && !modalFailed && !onPolicyPage && canReadStorage() && canShowModal();
  /** Reopened by someone whose earlier choice stands: it may be closed without an answer. */
  const dismissable = reopened && current !== null;

  // Follow the stored choice: Accept loads the tag; anything else stops it, deletes what an Accept left and, with no
  // choice at all, asks. After an event (not on load) a choice made for other words in another tab means this tab is out
  // of date: it stops, but does not ask with its old words, and leaves alone what an Accept there has stored.
  const follow = useCallback((onLoad: boolean) => {
    const c = readChoice();
    const other = onLoad ? null : otherVersionChoice();
    setCurrent(c);
    if (c === "granted") {
      accepted.current = true;
      grant(adsId, landingUrl());
    } else {
      accepted.current = false;
      deny(other !== "granted");
    }
    if (c !== null) setOpen(false);
    else if (!answered.current && !other) setOpen(true);
  }, [adsId]);

  // On first load, after a choice in another tab of this site (withdrawal stops the tag at once), and when Back
  // restores this page from memory, which got no storage events while it was away.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === CONSENT_STORAGE_KEY || e.key === null) follow(false);
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) follow(false);
    };
    // The banner leaves the page only if it crashed: without it an Accept cannot be taken back, so the tag stops too.
    const leave = () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onPageShow);
      deny(false);
    };
    try {
      dropExpiredChoices();
      follow(true);
      window.addEventListener("storage", onStorage);
      window.addEventListener("pageshow", onPageShow);
    } catch (e) {
      // React has no clean-up to call for an effect that did not finish.
      leave();
      throw e;
    }
    return leave;
  }, [follow]);

  // Where the words do not fit, they scroll and the two answers stay in view below them.
  useEffect(() => {
    if (open && words.current) return watchScroll(words.current);
  }, [open, modal, reopened]);

  // Visitor counts: every page the visit reaches, but only once the words about them have been seen or were accepted
  // before (lib/counts.ts decides, every time).
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_COUNTS_ENDPOINT) countPage(pathname);
  }, [pathname]);
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_COUNTS_ENDPOINT && open) return noticeOpened(countsWords.current, !reopened);
  }, [open, modal, reopened]);

  // Once closed, focus goes back to the control that opened it (not before: the page is inert under the box).
  useEffect(() => {
    if (open) return;
    const back = opener.current;
    opener.current = null;
    if (back?.isConnected) back.focus();
  }, [open]);

  // "Cookie settings" reopens the banner (also a click made before this chunk loaded) and moves focus to it.
  useEffect(
    () =>
      onOpenCookieSettings((el) => {
        opener.current = el;
        setCurrent(readChoice());
        setReopened(true);
        setOpen(true);
        requestAnimationFrame(() => region.current?.focus());
      }),
    [],
  );

  // Conversion: a click on any wa.me link while accepted. Bubble phase on document, so it runs after
  // capture-phase rewrites of the link (components/AdSource.tsx) and reads the tag actually sent.
  // It never prevents or delays the navigation.
  useEffect(() => {
    if (!conversionLabel) return;
    const onActivate = (e: MouseEvent) => {
      if (!accepted.current) return;
      if (e.type === "auxclick" && e.button !== 1) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!(a instanceof HTMLAnchorElement)) return;
      // With the ad click reference on (lib/clickref.ts), an ad visit's tag may carry its code, " [web-AD-K7M2Q9XP]":
      // source_tag stays "AD". The code grammar is the same on every shop site.
      const tag = whatsAppSourceTag(a, process.env.NEXT_PUBLIC_CLICK_REF_ENDPOINT ? / \[web-([A-Z]{1,2})(?:-[2-9BCDFGHJKMNPQRSTVWXZ]{8})?\]$/ : TAG_AT_END);
      if (tag === null) return;
      const params: Record<string, string | number> = {};
      if (conversionValue !== undefined && currency) {
        params.value = conversionValue;
        params.currency = currency;
      }
      if (tag) params.source_tag = tag;
      sendConversion(`${adsId}/${conversionLabel}`, params);
    };
    document.addEventListener("click", onActivate);
    document.addEventListener("auxclick", onActivate);
    return () => {
      document.removeEventListener("click", onActivate);
      document.removeEventListener("auxclick", onActivate);
    };
  }, [adsId, conversionLabel, conversionValue, currency]);

  // Reopened after a choice, then left alone: moving to another page closes it and the choice stands. The policy page
  // is the exception, so it can be read with the bar there. Someone undecided is asked again on the next page.
  const leaveOpen = useRef(true);
  useLayoutEffect(() => {
    leaveOpen.current = !dismissable || onPolicyPage;
  });
  useLayoutEffect(() => {
    if (leaveOpen.current) return;
    opener.current = null;
    setOpen(false);
    setReopened(false);
  }, [pathname]);

  // While the bar is open, keep focused elements clear of the banner (WCAG 2.4.11): scroll-padding-bottom makes the page
  // scroll a focused element above it, and the same space added under the page lets the last links get there.
  // Nothing above moves (the space is only added at the end), so there is no layout shift.
  useEffect(() => {
    if (!open || modal) return;
    const el = region.current;
    const root = document.documentElement;
    const body = document.body;
    const update = () => {
      if (!el) return;
      // offsetTop of a fixed element is its place in the viewport, without the entry animation's transform.
      const px = `${Math.max(0, Math.ceil(window.innerHeight - el.offsetTop))}px`;
      root.style.scrollPaddingBottom = px;
      body.style.paddingBottom = px;
    };
    update();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (el) ro?.observe(el);
    window.addEventListener("resize", update);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", update);
      root.style.scrollPaddingBottom = "";
      body.style.paddingBottom = "";
    };
  }, [open, modal]);

  const close = useCallback(() => {
    setOpen(false);
    setReopened(false);
  }, []);

  const choose = useCallback(
    (c: Choice) => {
      answered.current = true;
      const saved = writeChoice(c);
      if (process.env.NEXT_PUBLIC_COUNTS_ENDPOINT) noticeAnswered(c);
      if (c === "granted" && saved) {
        accepted.current = true;
        grant(adsId, landingUrl());
      } else {
        // Reject, or an Accept that could not be saved: nothing loads, nothing is sent.
        accepted.current = false;
        deny();
      }
      setCurrent(saved ? c : null);
      close();
    },
    [adsId, close],
  );

  // Escape closes the banner only when an earlier choice stands; without one it does nothing.
  useEffect(() => {
    if (!open || modal || !dismissable) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, modal, dismissable, close]);

  if (!open) return null;
  const content = (
    <>
      <div ref={words} role="group" aria-labelledby={titleId} className={css.words}>
        <p id={titleId} className={css.title}>
          {text.title}
        </p>
        <div id={bodyId}>
          <p className={css.body}>
            {text.body}{" "}
            <Link href={text.privacyHref} className={linkClassName}>
              {text.privacyLabel}
            </Link>
          </p>
          {text.counts && (
            <p ref={countsWords} className={css.body}>
              {text.counts.body}{" "}
              <Link href={text.counts.linkHref} className={linkClassName}>
                {text.counts.linkLabel}
              </Link>
            </p>
          )}
        </div>
        {reopened && current && <p className={css.now}>{current === "granted" ? text.nowAccepted : text.nowRejected}</p>}
      </div>
      <div className={css.actions}>
        <button type="button" className={`${acceptClassName} ${css.choice}`} onClick={() => choose("granted")}>
          {text.accept}
        </button>
        <button type="button" className={`${rejectClassName} ${css.choice}`} onClick={() => choose("denied")}>
          {text.reject}
        </button>
      </div>
    </>
  );
  if (modal) {
    return (
      <ConsentModal titleId={titleId} bodyId={bodyId} onDismiss={dismissable ? close : null} onFail={() => setModalFailed(true)}>
        {content}
      </ConsentModal>
    );
  }
  return (
    <section ref={region} role="region" aria-labelledby={titleId} tabIndex={-1} className={`${css.banner} ${css.bar}`}>
      {content}
    </section>
  );
}
