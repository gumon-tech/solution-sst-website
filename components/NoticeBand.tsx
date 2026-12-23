"use client";

import Link from "next/link";
import { noticeShownOn, type Notice } from "@/lib/notice";
import { useLondonDay } from "@/lib/use-london-day";

/**
 * One line under the header on every page, from data/notice.json. `notice` may still wait for its first
 * day: the HTML has it only if it shows on the build day, then the browser shows and hides it by its dates (same rule as PromoCards).
 */
export function NoticeBand({ notice, buildDay }: { notice: Notice | null; buildDay: string }) {
  const day = useLondonDay(buildDay);
  if (!noticeShownOn(notice, day)) return null;
  return (
    <div id="notice" role="status" data-notice={notice.code} className="on-plum bg-plum text-cream">
      <p className="container-x py-2.5 text-center text-sm font-medium">
        {notice.text}
        {notice.link && (
          <>
            {" "}
            <Link href={notice.link} className="link underline">
              Find out more
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
