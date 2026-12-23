"use client";

import { useEffect, useState } from "react";
import { londonDay } from "@/lib/promotions";

/**
 * Today's date in London, for everything on the site that has a last day (offers, notice). Starts as the build day, so the first
 * render equals the HTML; then follows the visitor's clock, so an ended offer leaves the screen even if the nightly rebuild did not
 * run, and also on a page left open over midnight.
 */
export function useLondonDay(buildDay: string): string {
  const [day, setDay] = useState(buildDay);
  useEffect(() => {
    const check = () => setDay(londonDay());
    check();
    const timer = setInterval(check, 15_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
    };
  }, []);
  return day;
}
