// Menu prices are written once, in data/services.json: the shop system changes them there by itself when Treatwell changes, so a
// price typed in a page's words or code would go stale. Fails on a typed price in content/, lib/, app/ or components/.
// The data files the shop writes (offers, copy, FAQ) are checked by their own validators against the menu.
// Run: node scripts/validate-prices.mjs
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TYPED = /£\s?\d|\bGBP\s?\d|\b\d+\s?(?:pounds|GBP)\b/;
/** Comments are not on the page: blank them, keeping the line numbers. The room's note at the top of
 * content/_booking-terms.md ("Confirmed by the lead on ...") is not on the page either (lib/content.ts reads the sections under it). */
const strip = (f, text) =>
  f.endsWith(".md") ? text.replace(/^Confirmed by the lead on .*$/m, "") : text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")).replace(/(^|\s)\/\/.*$/gm, "$1");
const typedIn = (f, text) => strip(f, text).split("\n").flatMap((line, i) => (TYPED.test(line) ? [`${f}:${i + 1}: a typed price: "${line.trim().slice(0, 80)}" (read it from lib/services.ts)`] : []));

const files = ["content", "lib", "app", "components"].flatMap((d) => readdirSync(path.join(root, d), { recursive: true }).map((f) => path.join(d, String(f))));
const problems = files.filter((f) => /\.(md|ts|tsx)$/.test(f)).flatMap((f) => typedIn(f, readFileSync(path.join(root, f), "utf8")));

for (const [f, text, want] of [
  ["content/a.md", "Thai Massage is £59 for 1 hour.", 1],
  ["app/a.tsx", "<p>from £ 39</p>", 1],
  ["app/a.tsx", "/** the £15 deposit */\n// £39\nconst a = `£${price}`; // £5", 0],
  ["content/a.md", "A 45 minute massage", 0],
])
  if (typedIn(f, text).length !== want) problems.push(`self-test: ${JSON.stringify(text)} should give ${want} problem(s)`);

if (problems.length) {
  console.error("Prices:\n- " + problems.join("\n- "));
  process.exit(1);
}
console.log("prices OK: no menu price is typed outside data/services.json");
