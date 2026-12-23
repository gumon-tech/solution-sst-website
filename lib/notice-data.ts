import file from "@/data/notice.json";
import { type Notice, type NoticeFile } from "@/lib/notice";
import { isNotOver, londonDay } from "@/lib/promotions";

/** The notice showing now or waiting for its first day, or null. NoticeBand shows and hides it by its dates (London). */
export function noticeForBuild(): { notice: Notice | null; buildDay: string } {
  const buildDay = londonDay();
  const n = (file as NoticeFile).notice;
  return { notice: n && isNotOver(n, buildDay) ? n : null, buildDay };
}
