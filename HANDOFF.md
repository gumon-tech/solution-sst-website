# HANDOFF · Sri Siam website (room KSSW, now held by KSST)

Written 2026-10-31 by KSSW (Lead, Opus 5.5). Read README.md first.

## State

Live at https://srisiamthaitherapyandwellness.co.uk, built from `main`. 15 pages: `/`, `/treatments/`, six `/treatments/<slug>/`, `/gift-vouchers/`, `/about/`, `/visit/`, `/tour/`, `/faq/`, `/privacy/`, `/careers/`, plus 404. This is the shop's main site since 5 Nov 2026 and is indexable.

Session of 5–6 Nov 2026 (room KSST): domain switched; palette brightened toward the old Wix site (#16); copy rebuilt from the owner's old-site wording within ASA/CAP rules (#18); "Greenwich, Cutty Sark" wherever the area is named and the address line without a lone "Greenwich" (#20, #21); the full name "Sri Siam Thai Therapy & Wellness" everywhere (#22); chat-editable data for the shop bot: hours, closures, notice, faq-extra, photos, build.json, deploy retry (#9, #17). check-site enforces the Greenwich and full-name rules. sst.gumon.io redirects to the new domain via a Cloudflare rule until about 5 Feb 2027 (room KWHL removes it after that).

How it was made (A19):

```
research, design direction, all copy    executor Fable 5.1   (design and long-form content, A10)
Next.js build, checks, screenshots      executor Sonnet 5.5  (multi-file UI from a complete spec)
copy sourcing pass (KWS ruling)         executor Opus 5.5    (customer-facing wording with legal exposure)
adversarial review                      executor Opus 5.5    (fresh context: wording, law, prices, links)
lead: data, images, redirects, fixes    Opus 5.5
```

## Google Ads work (25 Nov 2026, room KSST, for room KMKT)

- Live (#31): `[web-AD]` replaces every WhatsApp tag for a visit whose landing URL has `gclid` or `utm_source=google&utm_medium=cpc` (`components/AdSource.tsx`, page memory only, no cookie or storage; DIRECTION.md section 8; privacy notice says so). Checked live 25 Nov: `/?gclid=test` gives `[web-AD]` on every button, also after moving to `/treatments/`; a plain visit keeps the normal tags. KBOT told by Q-KSST-002 (machines/komphet-air/queue/KBOT); its current parser `\bweb-([A-Z]{1,2})\b` reads AD already.
- Live (#31): ad landing-page wording for CAP 3.1/12.1. No plural "therapists" outside /careers/ (one therapist takes bookings), Wat Pho removed everywhere until a certificate is on file (old wording in commit 43e6944; put it back in the singular for whoever holds the certificate, and remove the check-site rule and `UNCONFIRMED` in `scripts/lib/public-text.mjs`), after-effect lines removed on all six treatment pages and the FAQ. check-site fails on "Wat Pho" anywhere and "therapists" outside /careers/; public-text (so the shop bot too, via `public-text.json`) refuses "Wat Pho". Made by executor opus/high, reviewed independently by opus/high (no blockers).
- Live 25 Nov (#33, 09a5aed): Google Ads tag `AW-18595100523`, conversion "WhatsApp chat start (web)" (action 7917332382, label in `lib/site.ts`, value 1 GBP, count one; enhanced conversions off, no user data sent), behind the cookie banner: Consent Mode v2 basic, gtag.js loads only after Accept, Accept grants ad_storage + ad_user_data only (no remarketing, no Analytics; KMKT agreed). Checked live: nothing from Google before Accept; Accept loads gtag and sets _gcl_au/_gcl_aw; Reject via Cookie settings clears them; /privacy/ shows the Google Ads text. Made by executor opus/high, independent review opus/high (1 blocker, 5 should-fix, all fixed).
- Live 25 Nov (#38, 975c17a): click reference, option B (`lib/clickref.ts`, README "Ad click reference"), endpoint `https://sst-shop-agent.gumon.io/m/click` (KBOT: real mode, 204 + CORS for the site origin). With consent, ad visitors' buttons end `[web-AD-XXXXXXXX]` and the first WhatsApp tap per page POSTs code + gclid/gbraid/wbraid; Reject or no consent gives `[web-AD]`. Changing the banner or notice wording asks everyone again. Checked live with a test gclid `KSSTLIVETEST_0123456789abcdef`: Accept gave `[web-AD-76SSR76P]` and one POST answered 204; Reject gave `[web-AD]`, no POST, cookies cleared. That test code sits in KBOT's store and expires unclaimed after 8 days. Privacy text: retention 8 days unclaimed, else 90 days or sooner once reported (KBOT); server logs 12 months.
- Kept ad click and cookie choice (23 Dec 2026): after Accept the browser keeps the click reference (`lib/clickstore.ts`, `googleAds.clickKeepDays`), so a later visit still gives the coded tag. The cookie choice is a box to answer first (`googleAds.consentLayout`: `"modal"` or `"bar"`), always the bar on `/privacy/` and `/terms/`. A Reject that cannot be saved removes the earlier Accept. README, "Google Ads tag and cookie banner".

## Marketing soft opt-in (26 Nov 2026, room KSST, ticket Q-KMKT-011 for KMKT)

- **Update 26 Nov 2026 (ticket Q-KMKT-013, owner's order): the tickbox and the message marker were removed.** The owner's reason: the booking chat already tells customers, and anyone who does not want messages says so after booking. The notice is now a plain sentence without "You can stop at any time.", and opting out is by STOP or the email unsubscribe link (terms and privacy updated). The `public-text.mjs` guard against the old sentence stays. The bullets below describe the earlier version.

- Live (#40, a42730d): under the booking buttons (the home "how to book" band, the /treatments/ hero, and the options on each treatment page) the notice "By booking, you agree that Sri Siam Thai Therapy & Wellness may send you occasional news and offers ... You can stop at any time." with an **unticked** box "Please don't send me news and offers" (ICO: never pre-ticked). Ticking inserts `Please don't send me news and offers.` (`OPT_OUT_TEXT`, `lib/whatsapp.ts`) before the trailing tag of every wa.me link; the state is kept in memory only and works with `[web-AD]` and clickref. KBOT agreed on 26 Nov: the bot reads that sentence anywhere in the message (case-insensitive, either apostrophe, full stop optional) as `marketing_opt_out=true`; whatever was actually sent counts. The bot side is being built in its consent register.
- New `/terms/` page ("Booking terms", `#marketing`, footer link) and a Marketing messages section in the privacy notice (soft opt-in, legitimate interests, retention until opt-out, suppression record). The validators (`public-text.mjs`) reject the opt-out sentence in text the shop system writes, and copy slots and SEO cannot point at `terms`.
- Checked live on 26 Nov: thai-massage with `?gclid`: the box starts unticked; ticking marks all 7 links `... offers. [web-AD]`; unticking restores them exactly.
- Not done (lead's decision): no notice beside the header, sticky-bar, visit, gift and FAQ buttons. Those visitors get the notice in the bot's booking confirmation (KBOT plan section 2). Meta's opt-in policy risk for WhatsApp marketing sits with KMKT/KBOT (their plan section 4).
- Made by executor sonnet/medium (standard tier). Independent review by opus/high: no blockers; the should-fixes were done.

## Offers from the shop system (added 31 Oct 2026, room KSST)

`data/promotions.json` starts empty and nothing shows. The shop's WhatsApp system writes it by pull request after the manager confirms an offer in chat; `auto-merge-shop-agent.yml` merges it when the branch is `shop-agent/promotions-*`, only `data/promotions.json` changed, and `npm run check` passes, then dispatches `pages.yml`. Details and schema: README, "Promotions". Tag `PR` is registered in DIRECTION.md section 8.

Needs: the shop pod's `WEBSITE_GITHUB_TOKEN` (set by the lead). `main` must not require a pull request review, or the automatic merge waits for a person. The first pull request cannot be merged by the workflow until the workflow file is on `main`.

## Rules the site follows (keep them)

- Services, lengths and prices come only from `data/services.json`, copied from Treatwell venue 528970 (read via Treatwell Connect by room KSST, 30 Oct 2026 19:07 UTC). When the shop changes a price in Treatwell, change this file the same day (a person, or the shop system through a `shop-agent/services-*` pull request since 19 Nov 2026). Never type a price, a length or the opening hours into copy (`validate-hours.mjs` fails on a clock time in `content/*.md`).
- Every statement about how a treatment is done or what the shop has must trace to the Treatwell menu text or the shop's old Wix site (KWS ruling 31 Oct). No health-result claims (detox, circulation, pain, stress, swelling, immunity). No review quotes, ratings or aggregateRating (DMCC 2024).
- Every booking button is `https://wa.me/447903653786?text=<message> [web-X]`; the shop bot reads the tag. Register: DIRECTION.md section 8. The number takes normal calls but not WhatsApp calls; every place it is offered for calling says so. The old private number must never appear (check-site enforces it).
- Images: only the shop's own uploads from its Wix site (`63aa52_` files). The Wix stock photos (`11062b_` and bare-hash files) are licensed for Wix only and are not used. The herbal-compress photos were dropped because the compress is not on the menu.
- Deposit wording lives only in `content/_booking-terms.md` (£15 from `lib/site.ts`), as KSST confirmed on 31 Oct: £15 per WhatsApp booking by payment link, taken off the bill; rest by credit card, debit card or cash; full price online if preferred; moving with 24 hours' notice keeps the deposit. Cancelling or short notice is not settled, so the site stays vague.

## Switched to the shop's domain (5 Nov 2026)

1. Done: `lib/site.ts` url is `https://srisiamthaitherapyandwellness.co.uk` and `indexable: true` (robots meta, robots.txt and sitemap follow).
2. Done: `public/CNAME` and the Pages custom domain; Cloudflare DNS (Gumon's account): apex A to 185.199.108-111.153, `www` CNAME `gumon-tech.github.io`, DNS only. The Wix site is detached from the domain; sst.gumon.io is no longer served.
3. Done: `scripts/check-site.mjs` expects the new domain. Old Wix URLs have redirect stubs (`scripts/build-redirect-stubs.mjs`): `/services`, `/book-online`, `/contact`, `/about-us`, `/gallery` and the Wix system pages go to their new pages; `/service-page/*` and `/booking-calendar/*` are matched by keyword in `404.html`; any other unknown path shows the not-found page, which links home.
4. Done 6 Nov 2026: Google Business Profile (verified listing 11701451269298450188, managed from the shop's Google account in the Chrome profile "SST (Sri Siam)"): Website set to https://srisiamthaitherapyandwellness.co.uk/, menu link /treatments/. Two stray listings were handled: the duplicate was already disabled by Google; the unverified one with the old private number was removed by Khun Komphet. Search Console: domain property verified by a TXT record in Cloudflare (keep that record), sitemap submitted (14 pages; `/tour/` makes 15 once deployed: resubmit or let Google re-read it).

## Checks done on 31 Oct 2026

- check-site, eslint, tsc: pass. All 13 routes 200 on the live site; HTTPS enforced; CNAME was sst.gumon.io (domain switched on 5 Nov 2026).
- Lighthouse mobile (live): Performance 91 home, 98-100 others; Accessibility 100; Best Practices 100; SEO 69 only because of noindex (`is-crawlable` is the only failing audit).
- Every wa.me link: number 447903653786 and a valid tag; per-length messages name the exact Treatwell service and length. Prices on every page and in JSON-LD match Treatwell.
- Screenshots at 390 and 1280 checked by the lead.

## Open (not blocking)

1. Privacy notice: the shop's legal entity name (if any) should replace the trading name as controller; a retention period once the DPA settles it (proposed 24 months). It names Gumon Technology as the assistant provider and says data may go to Thailand and the United States; the DPA, IDTA and transfer risk assessment are still drafts and must be signed before real customer chats.
2. Late arrival: copy says the treatment may be shortened; whether the full price applies is not stated (ask the shop).
3. The deposit message on WhatsApp should state the deposit terms before the customer pays (for room KSST).
4. Done 6 Nov 2026: walking minutes measured by the lead with Google Maps walking directions from the shop (51.48263, -0.01891): Cutty Sark DLR 9 min (0.4 mile), the Cutty Sark ship 11 min (0.5 mile), Greenwich station 16 min (0.7 mile); now in `content/visit.md`, `content/home.md` and the home and visit titles/descriptions. Deptford station is still "a short walk" (not measured).
5. Facebook page not linked: ownership not verified.
6. Some photos look like stock or generated images uploaded by the shop; alt text describes them neutrally and does not claim they show the shop's own room. On 5 Nov 2026 the shop said `room-wood-purple` showed another shop's room; it was removed. Done 7 Nov 2026: the owner's own photos of the shop are on `/tour/` and `room-daylight` (made from them) replaces `room-pink-curtains` on Home "Visit", `/visit/` and `/about/`; `room-pink-curtains` remains only as the thai-massage secondary photo and should be replaced or confirmed with the shop. The certificates photo (shows a therapist's name and photograph) is published with the shop's agreement (7 Nov 2026, via Khun Komphet). Held back: photo 03 (the A-board shows the old private number at full size). The entrance and reception photos show that the shop is a room inside Carnaby Laser Clinic & Academy (their sign on the frontage, their reception desk); the copy never names it (check-site fails on "Carnaby"). Ask the shop whether directions should say so, and whether it is happy with those two photos. The A-board's old phone number is pixelated in the published entrance photo (`redact` in `data/tour.json`).
7. Deposit links: the shop bot's £15 deposit links are Wix Payment Links on the Wix site's primary domain (https://www.<domain>/_paylink/<id>). Since the switch they no longer open on the shop domain. Plan with room KBOT: make pay.<domain> the Wix primary domain and redirect /_paylink/* there. Meanwhile `out/404.html` forwards any `/_paylink/*` path (with query and hash) to `SITE.wixPaylinkBase` in `lib/site.ts` (the Wix site), so old www links still work; switch that constant to `https://pay.<domain>/_paylink` once pay. is connected.
8. Not yet run for real: the bot's positive path for hours, closures, notice and photos (promotions already merged through the new workflow, #14 #15). Room KBOT tests with draft/future data, then posts the closure for 24 Dec–4 Jan. The `services`, `copy` and `seo` concerns (19 Nov 2026) are ready on the site side; the bot has not used them yet.

9. Old Wix site and Google (8 Nov 2026, room KSST). The old site https://srisiamthaitherapy.wixsite.com/sri-siam-thai-therap stayed indexable with the same title, so it could compete with the new domain. Done: Wix Dashboard, SEO & GEO, SEO Settings, "Let search engines index your site" turned off (noindex on every page, sitemap removed; checked from outside). `/_paylink/*` is not touched, but a real deposit link has not been opened since (ask KBOT to open one). Five 301 redirects were also added in Wix (`/about-us`, `/gallery`, `/contact`, `/services`, `/gift-vouchers` to the new pages); they do not fire on the free wixsite.com URL and take effect only when pay.<domain> is the Wix domain. The home page cannot be redirected through the Wix API (site root). Not done: asking Google to remove the old URL (Search Console would need wixsite.com verified). Also done 8 Nov 2026: the Wix Home page was emptied to a "Our website has moved" notice with a button to the new site (published), and a Custom Code snippet in Wix (Settings, Custom code, "Redirect old home page to new site", Head, all pages) sends visitors of exactly `/sri-siam-thai-therap` to https://srisiamthaitherapyandwellness.co.uk/ after 3 seconds. It is a JavaScript redirect, not a 301, and it checks the path, so other Wix pages and `/_paylink/*` are untouched (tested: home redirects, `/payment-request-page` does not). Other old pages (about-us, services, gallery, contact) keep their old content with noindex. Do not turn indexing back on.

10. Google Ads tag (25 Nov 2026, live since #33): banner, Consent Mode v2 (measurement only: no remarketing, no Analytics) and the WhatsApp conversion event are built and not even compiled while `SITE.googleAds.id` is empty (README, "Google Ads tag and cookie banner"). The privacy notice switches with the id, so the branch can merge before the id arrives; turning it on is only setting `id` and `conversionLabel` in `lib/site.ts`. Set the conversion action to count "One". Known limit: an Accept given after an in-site page change sends the ad click reference with conversions in that page only (no `_gcl_aw` cookie).
10. Google "Book online" button (8 Nov 2026, room KSST): it opens google.com/maps/reserve/appt/... which answers 500 (Google side; reproduced on phone and desktop). The Business Profile booking link was `https://wa.me/447903653786?text=Hi%2C%20I%27d%20like%20to%20book%20a%20treatment%20%5Bweb-G%5D` (preferred) plus a treatwell.co.uk row. On 8 Nov the preferred link was changed to `https://srisiamthaitherapyandwellness.co.uk/treatments/` (the Treatwell row no longer shows after the save; not deleted by us). KWS ruling: keep it; recheck after 6 hours; if still 500 after 24 hours, treat it as Google's fault and leave it. Side effect: Google visitors no longer carry the `[web-G]` tag into WhatsApp.

## Content editing by the shop system (19 Nov 2026, room KSST)

The owner decided that managers, through the bot, may change the site's content fully (words, images, hours, closures, notices, FAQ extras, services and prices) but not its design (layout, components, styles, code, config), with automatic merges when the checks pass. Three concerns were added to `auto-merge-shop-agent.yml`, each exactly one `M data/<concern>.json` like promotions; details in README, "Data the shop system writes":

| Branch | File | May change |
|---|---|---|
| `shop-agent/services-<id>` | `data/services.json` | prices, lengths, option labels, names; add or remove a length; move a treatment to an existing group. Not: a new or removed treatment, a reorder, a new group, a price moved by more than half |
| `shop-agent/copy-<id>` | `data/copy.json` | the 59 text slots of `scripts/lib/copy-slots.json` (hero eyebrow, heading and lead of every page, main body paragraphs, each treatment's heading and intro), values only, plain text |
| `shop-agent/seo-<id>` | `data/seo.json` | title (60) and description (155) of the 14 pages in `scripts/lib/seo-pages.json`, values only |

- The bot never edits `content/*.md` (contract with TBOT, 19 Nov 2026): a copy value replaces one named piece of the markdown, `null` brings it back, and with every value `null` the built site is identical to the markdown-only site (compared file by file).
- Left out of the slots on purpose: `privacy.md`, `_booking-terms.md`, the deposit and paying lines, the health-safety cards, "Running late?", the gift voucher paying step, the photo-editing note on `/tour/`, the core FAQ, buttons and links. Adding a slot is a human pull request to `scripts/lib/copy-slots.json`; never add one whose text carries deposit, booking-terms, payment, privacy or health-safety wording.
- A new treatment still needs a person: its slug needs `content/treatments/<slug>.md`, photo slots in `scripts/lib/photo-slots.json` (the build fails on an unknown slot) and copy. Removing a whole treatment also needs a person (its page and the "You might also like" links to it).
- The opening hours used to be restated in `content/_shared.md`; they now come only from `data/hours.json` and a clock time typed into `content/*.md` fails the build.

## Shop photos (7 Nov 2026, room KSST)

- Source: the owner's WhatsApp chat ("เพ็นนี หมอนวด"), read from WhatsApp Desktop's local store on komphet-air for that one chat only (WhatsApp Web was not signed in). 19 premises photos (6 Nov) plus 9 pieces of shop material. Chat screenshots were not kept: they show customer messages and a Treatwell login.
- Originals are NOT in git. This repository is public, and the originals show the old private number (A-board, business cards) and a therapist's name and photograph (certificates). They are in Gumon's OneDrive at `10-Work/SST-Sri-Siam-Thai-Therapy/originals/` with `SHA256SUMS`, the same place as other client photos (PEL). That is 9.8 MB, so Git LFS was not needed for size; the reason is privacy. An earlier PR (#25) pushed them by mistake; it was closed and its branch deleted. Its commits may stay reachable by SHA on GitHub. Closed 7 Nov 2026: Khun Komphet decided to leave it ("ปล่อยไว้"), so no GitHub Support request.
- Rule for this repo from now on: a customer's original photos never go into a public git repository. Originals are kept in OneDrive only, and git holds only the web-ready, metadata-free versions.
- The files are WhatsApp-compressed 1080 px copies, so the site uses them at 480 and 960 px (or the crop's width) and never upscales. For sharper photos next time, ask the owner to send them as a "document" (uncompressed).
- Tools: see `docs/photo-tools.md`. The tour edits are scripted (`npm run tour-images`, sharp) and stay natural: crop, light, colour cast. The only thing hidden is the old phone number.
- Claude in Chrome: the only browser connected to the shared Claude account was คุณโอ's Chrome on tongo (Windows). Use Chrome only when `list_connected_browsers` shows a macOS browser with onThisComputer=true, selected by deviceId.

## Shop bot integration (room KSST, 31 Oct 2026)

Room KSST now holds this repo (KSSW closed). The Sri Siam shop bot (k8s ns shop-sst, release 20261031-0133) publishes promotions here:

- The bot opens one PR at a time on a `shop-agent/promotions-*` branch that changes only `data/promotions.json`. `auto-merge-shop-agent.yml` runs `site-check` (no token, no stored credentials), then merges and dispatches Pages. The bot tells the manager when the card is live or if a stage failed.
- Main has a ruleset (id 26252392): every change needs a pull request and a passing `site-check`, 0 approvals, nobody can bypass. Human edits go through a PR too.
- 22 Dec 2026 (room TPWEB): the workflow runs on `pull_request`. GitHub refuses `pull_request_target` on public repositories by default, so `site-check` never started from 8 Dec and the bot's PRs #43 to #45 did not reach the site. The bot's token must never get the Workflows permission.
- Tested 31 Oct: PR #1 added a TEST card, PR #2 ended it; both merged and deployed.
- The bot's token is a fine-grained PAT limited to this repo (contents and pull requests write), expiring 30 Oct 2027. Renew it before then.
- Team publishing is off (`web.team_sync: false` in the bot) until the shop consents to staff names on the site.
