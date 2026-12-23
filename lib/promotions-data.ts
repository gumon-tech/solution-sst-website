// Server side only: reads data/promotions.json at build time.
import { readFileSync } from "node:fs";
import path from "node:path";
import { isNotOver, londonDay, type Promotion, type PromotionsFile } from "@/lib/promotions";

export function loadPromotions(): PromotionsFile {
  return JSON.parse(readFileSync(path.join(process.cwd(), "data", "promotions.json"), "utf8")) as PromotionsFile;
}

/**
 * Offers the home page gets: the ones showing now and the ones waiting for their first day. PromoCards writes only those of the
 * build day into the HTML; the browser shows and hides each one by its own dates (London), so neither waits for the nightly rebuild.
 * An offer that has not started is only in the page's script data, never in its text, metadata or structured data.
 */
export function promotionsForBuild(): { promos: Promotion[]; buildDay: string } {
  const buildDay = londonDay();
  return { promos: loadPromotions().promotions.filter((p) => isNotOver(p, buildDay)), buildDay };
}
