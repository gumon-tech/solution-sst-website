// Post-build: an offer or notice that has not started must not be announced to a search engine. Its words may be only in the page's
// script data, from which the browser shows it on its first day: never in the text, the metadata or the structured data (JSON-LD).
// Also fails when that script data is missing, because the item would then wait for a rebuild. Run: node scripts/check-not-started.mjs [out-dir]
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const out = process.argv[2] ?? "out";
const json = (name) => JSON.parse(readFileSync(`data/${name}.json`, "utf8"));
const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const waiting = (x) => x && x.status === "live" && x.starts > day;
const flat = (s) => s.replace(/&#x27;|&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/<!--.*?-->/g, "").replace(/\s+/g, " ");
const promotions = json("promotions").promotions;
const titlesNow = new Set(promotions.filter((p) => p.status === "live" && p.starts <= day && day <= p.ends).map((p) => p.title));
const items = promotions.filter(waiting).map((p) => ({ code: p.code, words: titlesNow.has(p.title) ? [p.detail] : [p.title, p.detail] }));
const notice = json("notice").notice;
if (waiting(notice)) items.push({ code: notice.code, words: [notice.text] });

const problems = [];
let pages = 0;
for (const file of readdirSync(out, { recursive: true }).map(String).filter((f) => f.endsWith(".html"))) {
  pages++;
  const html = readFileSync(path.join(out, file), "utf8");
  // Everything but the page's own scripts; JSON-LD stays, because search engines read it.
  const read = flat(html.replace(/<script(?![^>]*application\/ld\+json)[\s\S]*?<\/script>/gi, ""));
  for (const item of items) {
    for (const words of item.words) if (read.includes(flat(words))) problems.push(`${file}: ${item.code} has not started, but the page already says "${words.slice(0, 60)}"`);
    if (file === "index.html" && !html.includes(item.code)) problems.push(`${file}: ${item.code} is not in the page's data, so it cannot start by itself`);
  }
}
if (!pages) problems.push("no pages found");
if (problems.length) {
  console.error("Offers and notices that have not started:\n- " + problems.join("\n- "));
  process.exit(1);
}
console.log(`not started OK: ${items.length} waiting (${items.map((i) => i.code).join(", ") || "none"}), ${pages} pages`);
