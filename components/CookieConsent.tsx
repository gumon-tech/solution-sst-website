"use client";

import { Component, useEffect, useState, type ComponentType, type ReactNode } from "react";
import type { AdsConsentProps } from "@/components/AdsConsentBanner";
import type { CountsSwitchProps } from "@/components/CountsSwitch";
import { onBannerWanted, openCookieSettings, whenBannerRuns } from "@/lib/consent-open";

/**
 * Entry points for the cookie banner and the consent-gated Google Ads tag. Shop-neutral (reused on
 * other shop sites): the Ads id, the conversion label, the words and the button classes come in as props.
 *
 * process.env.NEXT_PUBLIC_GOOGLE_ADS_ID is set at build time by next.config.mjs from lib/site.ts
 * (SITE.googleAds.id). When it is "", the bundler drops both branches below that hold the banner, so
 * no banner code, gtag loader or consent CSS (AdsConsentBanner.module.css) is built at all.
 *
 * - <AdsConsent>: the banner, the gtag loader and the WhatsApp conversion hook, lazy-loaded. The page never depends
 *   on it: if its chunk does not load, or it throws, there is no banner and the rest of the page stays as it was.
 *   No banner is never a yes: the gtag loader is in the same chunk, and the ad click reference waits for the banner
 *   (lib/consent-open.ts).
 * - <CookieSettingsButton>: reopens the banner so a visitor can change their mind. One in the footer
 *   of every page and one on the privacy notice. A click before the banner has loaded is kept; after a failure it
 *   loads the banner again.
 * - <CountsSwitch>: turns visitor counts off and on, in the same two places. In the banner's chunk, with lib/consent.ts,
 *   so that code stays out of the layout; not built while NEXT_PUBLIC_COUNTS_ENDPOINT is "". It starts once a banner
 *   runs: without one nothing is counted (lib/counts.ts).
 */
const loadBanner = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID ? () => import("@/components/AdsConsentBanner").then((m) => m.AdsConsentBanner) : null;

/** After a failed load: one more try by itself, this much later. Any further try is a press on "Cookie settings". */
const RETRY_MS = 3000;

/** Shows nothing instead of a part that threw, so that React does not take the whole page down with it. */
class Contained extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export const AdsConsent: ComponentType<AdsConsentProps> = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID
  ? function AdsConsent(props: AdsConsentProps) {
      // Not React.lazy: it throws a failed import into the page and keeps the failure for good. A new `round` starts a
      // banner that threw afresh.
      const [loaded, setLoaded] = useState<{ Banner: ComponentType<AdsConsentProps>; round: number } | null>(null);
      useEffect(() => {
        if (!loadBanner) return;
        let gone = false;
        let busy = false;
        let timer: number | undefined;
        const load = async (retry: boolean) => {
          if (busy) return;
          busy = true;
          window.clearTimeout(timer);
          try {
            const Banner = await loadBanner();
            if (!gone) setLoaded((was) => ({ Banner, round: (was?.round ?? 0) + 1 }));
          } catch {
            if (!gone && retry) timer = window.setTimeout(() => load(false), RETRY_MS);
          }
          busy = false;
        };
        load(true);
        const off = onBannerWanted(() => load(false));
        return () => {
          gone = true;
          window.clearTimeout(timer);
          off();
        };
      }, []);
      if (!loaded) return null;
      return (
        <Contained key={loaded.round}>
          <loaded.Banner {...props} />
        </Contained>
      );
    }
  : function AdsConsent() {
      return null;
    };

const Nothing: ComponentType<CountsSwitchProps> = () => null;

export const CountsSwitch: ComponentType<CountsSwitchProps> = process.env.NEXT_PUBLIC_COUNTS_ENDPOINT
  ? function CountsSwitch(props: CountsSwitchProps) {
      const [Switch, setSwitch] = useState<ComponentType<CountsSwitchProps> | null>(null);
      useEffect(
        () =>
          whenBannerRuns(() => {
            import("@/components/AdsConsentBanner").then((m) => setSwitch(() => m.CountsControl)).catch(() => {});
          }),
        [],
      );
      // Until then its name only: a button could not work yet.
      if (!Switch)
        return (
          <div className={props.className} data-counts-switch="">
            <p>{props.text.name}</p>
          </div>
        );
      return (
        <Contained>
          <Switch {...props} />
        </Contained>
      );
    }
  : Nothing;

interface SettingsProps {
  className?: string;
  children: ReactNode;
}

export const CookieSettingsButton: ComponentType<SettingsProps> = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID
  ? function CookieSettingsButton({ className, children }: SettingsProps) {
      return (
        <button type="button" data-cookie-settings="" className={className} onClick={(e) => openCookieSettings(e.currentTarget)}>
          {children}
        </button>
      );
    }
  : function CookieSettingsButton() {
      return null;
    };
