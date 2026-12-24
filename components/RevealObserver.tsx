"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Adds `.in` to [data-reveal] and [data-orn] elements once, when they scroll into view. The only owner of `.js` on
 * <html>, which hides them until then: set here, once the app runs, so a page whose scripts fail hides nothing. What is
 * on the screen at that moment has been seen already and stays.
 */
export function RevealObserver() {
  const pathname = usePathname();
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal], [data-orn]"));
    const root = document.documentElement;
    if (!root.classList.contains("js")) {
      for (const el of els) if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add("in");
      root.classList.add("js");
    }
    if (!("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.01 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [pathname]);
  return null;
}
