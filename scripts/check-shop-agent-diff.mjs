// Diff-aware rules for shop-agent pull requests: compares data/<concern>.json at HEAD^1 (main) and HEAD (the merge result)
// and rejects edits to wording that is already on the site and removals. Run by .github/workflows/auto-merge-shop-agent.yml.
//   node scripts/check-shop-agent-diff.mjs <promotions|hours|closures|notice|faq-extra|photos|services|copy|seo>
import { spawnSync } from "node:child_process";
import { checkPublicText, isMenuPriceProblem, loadFacts } from "./lib/public-text.mjs";
import { checkDiff, CONCERNS, fileOf, newOfferTexts } from "./lib/shop-agent-diff.mjs";

const concern = process.argv[2];
if (!CONCERNS.includes(concern ?? "")) {
  console.error(`usage: check-shop-agent-diff.mjs <${CONCERNS.join("|")}>`);
  process.exit(2);
}
const show = (ref) => {
  const r = spawnSync("git", ["show", `${ref}:${fileOf(concern)}`], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0) {
    console.error(`cannot read ${fileOf(concern)} at ${ref}: ${r.stderr.trim()}`);
    process.exit(1);
  }
  try {
    return JSON.parse(r.stdout);
  } catch (e) {
    console.error(`${fileOf(concern)} at ${ref} is not valid JSON: ${e.message}`);
    process.exit(1);
  }
};
const [before, after] = [show("HEAD^1"), show("HEAD")];
const errors = checkDiff(concern, before, after);
// scripts/validate-promotions.mjs only warns about an old menu price in an offer (the menu may change under it); a new offer must be right.
if (concern === "promotions") for (const t of newOfferTexts(before, after)) errors.push(...checkPublicText(t, loadFacts()).filter(isMenuPriceProblem));
if (errors.length) {
  console.error(`${fileOf(concern)}: changes the shop system may not make:\n- ` + errors.join("\n- "));
  process.exit(1);
}
console.log(`shop-agent diff OK for ${concern}`);
