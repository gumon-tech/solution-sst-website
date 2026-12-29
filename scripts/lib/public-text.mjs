// The rules every piece of text the shop system writes must pass before it can reach the public site.
// One module, used by validate-promotions.mjs and every other validate-*.mjs. The same lists are exported to
// scripts/lib/public-text.json (node scripts/lib/export-public-text.mjs) so the shop bot can run them before it opens a pull request.
// Plain Node, no dependencies.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export const EMOJI = /\p{Extended_Pictographic}/u;
// The public text of this shop is English; the shop system refuses Thai script too.
export const THAI = /[฀-๿]/;
export const LINK = /https?:\/\/|www\./i;
export const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
export const PHONE_LIKE = /(?<![\w])\+?\d[\d\s().-]{7,}\d/;
export const PHONE_MIN_DIGITS = 9;
// First digits only: this repository is public, so the full number is never written here.
export const OLD_NUMBER_FRAGMENTS = ["07497", "+447497", "7497 4"];
export const WEB_TAG = /\[web-/i;
/** The old opt-out sentence (a tickbox that was removed): never written in the text, so it cannot be mistaken for a marker. */
export const OPT_OUT = /please don['\u2019\u2018]t send me news and offers/i;
// Health claims the site never makes (UK ASA / CAP code): claims to treat, and medical conditions. Ordinary words of a
// massage menu (tension, sleep, stress, muscles, stiff, knots, posture, joints, energy, breath, wellbeing, therapy,
// therapist, lymphatic drainage, recovery, sore, relax) are allowed (24 Dec 2026), except as a treatment promise: treat, fix,
// prevent, improve, reduce, boost, eliminate or help with, followed within four words by one of the body words ("fixes your posture", "treats muscle tension").
// The shop bot runs this in Python's `regex` module: keep to syntax both languages share.
const HEALTH_TERMS = [
  "detox\\w*", "toxins?", "cur(?:e|es|ed|ing|ative)", "heal(?:s|ed|ing|er|ers)?", "remed(?:y|ies|ied|ial)", "alleviat\\w*",
  "relie(?:f|ve|ves|ved|ver|vers|ving)", "pain(?:s|ed|ful|fully|less|killers?)?", "ach(?:e|es|ed|ing|y)",
  "(?:back|head|neck|tooth|ear|stomach)[- ]?ache\\w*", "migraine\\w*", "(?:anti[- ]?)?inflam\\w*", "circulat\\w*", "blood[- ](?:pressure|flow)",
  "immun\\w*", "weight[- ]?loss", "(?:lose|loses|losing) weight", "weight (?:management|reduction)", "slim\\w*", "hormon\\w*", "digest\\w*",
  "arthriti\\w*", "sciatic\\w*", "insomnia\\w*", "anxi(?:ety|ous)", "depress(?:ion|ed|ive)", "fibromyalgia", "eczema", "asthma\\w*",
  "diabet\\w*", "cancer\\w*", "covid", "rheumat\\w*", "fatigue\\w*", "swell(?:s|ing)?", "swollen", "cramps?", "spasms?",
  "back problems?", "trapped nerves?", "lymph", "lymph nodes?", "lymph(?:o?edema)", "lymphatic (?:system|flow)",
  "injur\\w*", "rehab\\w*", "chronic\\w*", "symptom\\w*", "diagnos\\w*", "illness(?:es)?", "disease\\w*",
  "medic(?:al|ally|ine|ines|inal|ation|ations)", "clinical(?:ly)?", "physio\\w*", "chiropract\\w*", "osteo\\w*", "therapeutic(?:ally)?",
];
const BODY_WORDS = "(?:tension|sleep\\w*|stress\\w*|muscles?|muscular|tight\\w*|stiff\\w*|knots?|posture|joints?|energy|breath\\w*|sore\\w*|recover\\w*|lymphatic)";
const PROMISE_VERBS = "(?:treat(?!\\s+(?:yourself|someone|for))(?:s|ed|ing)?|fix(?:es|ed|ing)?(?!\\s+(?:price|rate))|prevent(?:s|ed|ing)?|improv(?:e|es|ed|ing)(?!\\s+booking)|reduc(?:e|es|ed|ing)(?!\\s+(?:price|rate))|lower(?:s|ed|ing)?(?!\\s+(?:back|price))|increas(?:e|es|ed|ing)(?!\\s+(?:the\\s+)?pressure)|correct(?:s|ed|ing)?(?!\\s+(?:the\\s+)?pressure)|combat(?:s|ing)?|speed(?:s|ing)?(?: up)?|boost(?:s|ed|ing)?|eliminat(?:e|es|ed|ing)|help(?:s|ing)? (?:with|your|you(?=\\s+(?:to\\s+)?sleep)))";
// Up to three words between the verb and the body word; a comma or full stop ends the reach. Prices, the lower
// back, pressure and "a treat for" are ordinary wording and pass. Ease, release, loosen and soothe are allowed on purpose:
// they say how a massage feels ("release tension"), as "tight shoulders" and "sore muscles" do.
const PROMISE = `${PROMISE_VERBS}(?:[\\s-]+[\\w'’]+){0,3}?[\\s-]+${BODY_WORDS}`;
export const HEALTH = new RegExp(`\\b(${[...HEALTH_TERMS, PROMISE].join("|")})\\b`, "i");
// No review claims in text the bot writes: the only reviews on the site are the real Google ones a person copied into
// content/home.md, with their source (24 Dec 2026; DMCC Act 2024 bans fake ones).
export const REVIEW_WORDS = /(\breviews?\b|\breviewed\b|\brated\b|\bratings?\b|\bstars?\b|★|⭐|\b5[- ]?stars?\b|\btestimonials?\b|\btrustpilot\b|\bgoogle reviews?\b)/i;

// The shop is always named in full: "Sri Siam Thai Therapy & Wellness" (owner's rule, 6 Nov 2026). "Sri Siam" not followed by
// " Thai Therapy & Wellness" (or its HTML-escaped "&amp;" form) is refused, and so is "SriSiam" (lowercase srisiam in the email
// address and domain is fine: the match is case-sensitive).
export const SHORT_NAME = /Sri Siam(?! Thai Therapy (?:&|&amp;) Wellness)|SriSiam/;

/** Facts from the repo the rules depend on: service prices, the deposit and the shop's exact display name. */
export function loadFacts(root = ROOT) {
  const services = JSON.parse(readFileSync(path.join(root, "data/services.json"), "utf8")).services;
  const site = readFileSync(path.join(root, "lib/site.ts"), "utf8");
  return {
    servicePrices: new Set(services.map((s) => s.price_gbp)),
    deposit: Number(/depositGbp:\s*(\d+)/.exec(site)?.[1]),
    // The shop's exact display name is left out of the health test, whatever words it uses; the same as the shop system.
    shopName: /\bname:\s*"([^"]+)"/.exec(site)?.[1] ?? "",
  };
}

export const scrubName = (t, shopName) =>
  shopName ? t.split(new RegExp(shopName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")).join(" ") : t;

export const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
export const isTimestamp = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(s);

/** "Monday 30 November 2026" for a YYYY-MM-DD date. */
export const dateLabel = (s) => {
  const d = new Date(`${s}T00:00:00Z`);
  const f = (o) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(d);
  return `${f({ weekday: "long" })} ${d.getUTCDate()} ${f({ month: "long" })} ${d.getUTCFullYear()}`;
};

/**
 * Problems in one piece of public text, as short messages (the caller adds where). Empty array = fine.
 * facts: from loadFacts(). options:
 *   money: "discount" (default: a "£5 off" style amount is fine) or "none" (no £ at all)
 */
export function checkPublicText(t, facts, { money = "discount" } = {}) {
  const out = [];
  const head = `"${t.slice(0, 40)}"`;
  if (EMOJI.test(t)) out.push(`emoji in ${head}`);
  if (LINK.test(t)) out.push(`link in ${head} (the only link on a card is the shop's own WhatsApp button)`);
  if (EMAIL.test(t)) out.push(`email address in ${head}`);
  if (PHONE_LIKE.test(t) && t.replace(/\D/g, "").length >= PHONE_MIN_DIGITS) out.push(`phone-like number in ${head}`);
  if (OLD_NUMBER_FRAGMENTS.some((f) => t.includes(f))) out.push("the old private phone number");
  if (WEB_TAG.test(t)) out.push("the [web-X] tag is added by the site, not written in the text");
  if (OPT_OUT.test(t)) out.push("the marketing opt-out sentence is not used on this site: do not write it in the text");
  if (SHORT_NAME.test(t)) out.push(`the shop's short name in ${head} (always write "Sri Siam Thai Therapy & Wellness" in full)`);
  if (THAI.test(t)) out.push(`Thai script in ${head} (the public text is English)`);
  if (HEALTH.test(scrubName(t, facts.shopName))) out.push(`health-result wording in ${head} (the site makes no health claims)`);
  if (REVIEW_WORDS.test(t)) out.push(`review or rating wording in ${head} (only the real Google reviews on the home page are quoted)`);
  // Service prices come only from data/services.json. A discount amount ("£5 off") is fine.
  for (const m of t.matchAll(/£(\d+(?:\.\d+)?)/g)) {
    if (money === "none") {
      out.push(`£${m[1]}: no money amounts in this field`);
      continue;
    }
    const v = Number(m[1]);
    const after = t.slice(m.index + m[0].length, m.index + m[0].length + 24).toLowerCase();
    const before = t.slice(Math.max(0, m.index - 12), m.index).toLowerCase();
    const isDiscount = /^\s*(off|discount|gift voucher|voucher|credit|saving)/.test(after) || /(save|off|take|extra)\s*$/.test(before);
    if (!isDiscount && v !== facts.deposit && !facts.servicePrices.has(v)) out.push(`£${m[1]} is neither a discount, the deposit nor a price in services.json`);
  }
  return out;
}

/**
 * True for the "is neither a discount, the deposit nor a price in services.json" problem of checkPublicText. An offer that quoted the menu
 * price when it was written may outlive that price: the prices follow Treatwell by themselves, so that must warn, not stop the whole site.
 */
export const isMenuPriceProblem = (m) => /^£[\d.]+ is neither a discount/.test(m);

/** Shared helpers for the small validators: collect errors, load JSON, print and exit. */
export function makeReporter(name) {
  const errors = [];
  return {
    fail: (m) => errors.push(m),
    errors,
    finish(okMessage) {
      if (errors.length) {
        console.error(`${name} has problems:\n- ` + errors.join("\n- "));
        process.exit(1);
      }
      console.log(okMessage);
    },
  };
}

export function loadJsonOrExit(file, label) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    console.error(`${label} is not valid JSON: ${e.message}`);
    process.exit(1);
  }
}

export const isObject = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
