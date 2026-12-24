"use client";

import { useEffect, useId, useState } from "react";
import { countsOff, onCountsChange, setCounts, type CountsOff } from "@/lib/counts";

/** Words from content/_shared.md (section visitor-counts); every state but "on" is a reason of lib/counts.ts countsOff(). */
export interface CountsSwitchProps {
  text: Record<"name" | "on" | "turnOff" | "turnOn" | NonNullable<CountsOff>, string>;
  className?: string;
  buttonClassName?: string;
}

/**
 * The visitor's own switch, with the state now and, when it is off for another reason, that reason instead of a
 * button that could not change it. Shop-neutral. Use it through components/CookieConsent.tsx (lazy, and not built
 * while visitor counts are off).
 */
export function CountsSwitch({ text, className, buttonClassName }: CountsSwitchProps) {
  // undefined until the browser has been asked, so the page never shows a state it does not know.
  const [off, setOff] = useState<CountsOff | undefined>(undefined);
  const id = useId();
  useEffect(() => {
    const refresh = () => setOff(countsOff());
    refresh();
    return onCountsChange(refresh);
  }, []);

  const mine = off === "switch" || off === "unsaved" || off === "earlier";
  return (
    <div className={className} data-counts-switch="">
      <p id={id} aria-live="polite">
        {text.name}
        {off === undefined ? "" : `: ${text[off ?? "on"]}`}
      </p>
      {(!off || mine) && (
        <button type="button" aria-describedby={id} className={buttonClassName} onClick={() => setCounts(mine)}>
          {mine ? text.turnOn : text.turnOff}
        </button>
      )}
    </div>
  );
}
