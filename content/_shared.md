# Shared copy: header, footer, sticky bar, closing band, hours

## header

- Wordmark line 1: Sri Siam
- Wordmark line 2: Thai Therapy & Wellness
- Nav: Treatments -> /treatments/ · About -> /about/ · Gift Vouchers -> /gift-vouchers/ · Visit -> /visit/ · Tour -> /tour/ · FAQ -> /faq/
- Button (primary, tag N): Book on WhatsApp
- Mobile menu button label: Menu (aria-label "Open menu" / "Close menu")
- Mobile menu footer line: {{hours_sentence}}

## sticky-bar (phones only)

- Button (primary, tag SB): Book on WhatsApp
- Icon button (secondary, aria-label "See the treatment menu") -> /treatments/

## closing-band

Used on every page except Privacy and 404.

Eyebrow: Begin your journey of serenity

### Book your treatment in a message

Book an authentic Thai treatment in one WhatsApp chat. Tell us which treatment you would like and when suits you, and we reply and confirm your time.

- Button (primary, tag T): Book on WhatsApp
- Line under the button: Questions? Call {{phone_display}}: phone calls or WhatsApp messages, no WhatsApp calls.

## footer

Column 1 (brand): logo · Sri Siam Thai Therapy & Wellness · Traditional Thai massage in Greenwich, Cutty Sark, London SE8.

Column 2 (visit):
- Heading: Visit
- {{address}}
- Link: Directions on Google Maps -> {{maps_url}}
- {{hours_table}} (compact lines from data/hours.json: closed days first, then one line per run of days with the same hours)

Column 3 (contact):
- Heading: Contact
- Call or WhatsApp: {{phone_display}} (link, tag F)
- Line: Phone calls or WhatsApp messages, no WhatsApp calls.
- Email: {{email}}
- Link: Read our reviews on Google -> {{maps_url}}

Column 4 (pages): Treatments · About · Gift Vouchers · Visit · Tour · FAQ · Careers · Booking terms · Privacy

Legal line: © {{year}} Sri Siam Thai Therapy & Wellness. Website by Gumon Technology.

## cookie-banner (read only when lib/site.ts googleAds.id is set, and may be left out otherwise; the settings button sits in the footer of every page and on the privacy notice)

While the ad click reference is on (lib/site.ts googleAds.clickEndpoint set), the consent text version ("cv") is worked out from this section as shown then, plus the Google Ads and click-reference wording of the privacy notice (scripts/lib/consent-version.mjs). Any change to them gives a new version, which asks everyone again; there is nothing to bump by hand.

- Title: Your cookie choice

{{#if click_ref}}

- Text: With your permission, we and Google use cookies to measure our ads. If you came from an ad, we also keep its click reference in your browser for up to {{click_keep_days}} days, share it with our booking system, and tell Google if you book or visit and what you paid. None of this happens unless you accept, and you can book either way.

{{else}}

- Text: We would like to use Google Ads cookies to see which of our ads lead people to our WhatsApp buttons. Nothing from Google loads unless you accept.

{{/if}}

{{#if visitor_counts}}

- Counts text: Separately, and on by default, we count page views, button presses, phone or computer, the kind of site people come from, and slow or broken pages. We keep daily totals only, with no ID, to improve this website. Reject turns this off too.
- Counts link: Turn off just the counts -> /privacy/#visitor-counts

{{/if}}

- Privacy link: Privacy notice -> /privacy/
- Accept button: Accept
- Reject button: Reject
- After accepting: You have accepted. Reject stops this from now on.
- After rejecting: You have rejected.
- Settings button: Cookie settings

## visitor-counts (read only when lib/site.ts visitorCounts is on; the switch in the footer of every page and on the privacy notice)

Name and state are shown together: "Visitor counts: on."

- Name: Visitor counts
- On: on.
- Turned off: off. You turned them off in this browser.
- Turned off, not saved: off until you reload or close this page. Your browser did not save this choice.
- Off by Reject: off, because you chose Reject in Cookie settings.
- Off by earlier Reject: off, because you chose Reject under another version of our cookie notice.
- Off by browser signal: off, because your browser sends the Global Privacy Control signal.
- Off by blocked storage: off, because your browser blocks this website's storage.
- Turn off button: Turn off visitor counts
- Turn on button: Turn on visitor counts

## hours (data/hours.json)

The opening hours live only in `data/hours.json` (changed by the shop system through an hours pull request) and are rendered by `lib/hours-text.ts`; they are never typed in prose, so nothing here goes stale when they change.

Sentence form: {{hours_sentence}}
Table form: {{hours_table}}, seven rows, Monday first; a closed day reads "Closed".

## phone line (used wherever the number is offered for calling)

Call or WhatsApp {{phone_display}}: phone calls or WhatsApp messages, but no WhatsApp calls. WhatsApp voice and video calls do not connect on this number.
