// Visitor counts (lib/counts.ts) in a real browser: what leaves it, and when. Run after `next build`:
//   node scripts/test-counts.mjs        (Node 22 or later, Chrome and openssl; CHROME_PATH if Chrome is elsewhere)
// The words on the site promise daily totals with no ID, nothing about ads, and an end at once on Reject, the
// switch or the browser's privacy signal. Reading the source cannot prove that, so this serves out/ here, sends
// EVERY other host name to one local receiver (no request can leave this machine) and compares each request to
// the counting address, whole, with the one expected. Shop-neutral: only the "This shop" block differs.
// No dependencies: it drives Chrome over its own debugging protocol.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ---- This shop -----------------------------------------------------------------------
const HOST = "sst-shop-agent.gumon.io";
const SITE_ID = "sst";
/** The page with the full words and the switch. */
const POLICY = "/privacy/";
const KEYS = "ads-consent:";
const OLD_KEY = "ads-consent:sst-00000000";
const OFF_KEY = "counts-off";
const CLICK_KEY = "ads-click";
/** This shop never had an undated key. */
const UNDATED_KEY = null;
// ----------------------------------------------------------------------------------------

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "out");
const block = /visitorCounts:\s*\{([\s\S]*?)\n  \}/.exec(readFileSync(path.join(ROOT, "lib/site.ts"), "utf8"))?.[1] ?? "";
const ON = /\bon:\s*true\b/.test(block) && /\bendpoint:\s*"[^"]/.test(block);
const WORDS = /on by default, we count page views/i;
const DAY = 86_400_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
function check(name, ok, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || !detail ? "" : `\n     ${detail}`}`);
}

// ---- one sender -------------------------------------------------------------------------
// The counting address may be used in one file only, and only these files may send anything by themselves.
function* sources(dir) {
  for (const name of readdirSync(path.join(ROOT, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(path.join(ROOT, rel)).isDirectory()) yield* sources(rel);
    else if (/\.(ts|tsx|js|mjs)$/.test(name)) yield rel;
  }
}
const code = ["app", "components", "lib"].flatMap((d) => [...sources(d)]).map((f) => [f, readFileSync(path.join(ROOT, f), "utf8")]);
const using = (re) => code.filter(([, s]) => re.test(s)).map(([f]) => f).sort().join(" ");
const senders = using(/\bfetch\s*\(|sendBeacon|XMLHttpRequest|\bnew (Image|WebSocket|EventSource)\b/);
check("only lib/clickref.ts and lib/counts.ts send anything", senders === "lib/clickref.ts lib/counts.ts", senders);
const users = using(/visitorCounts\.endpoint(?!\s*!==)|NEXT_PUBLIC_COUNTS_ENDPOINT\s*(\?\?|\|\|)|m\/count\b(?=["'`])/);
check("only lib/counts.ts uses the counting address", users === "lib/counts.ts lib/site.ts", users);
const reads = /URLSearchParams|Math\.random|performance\.now|timeOrigin|navigator\./.exec(readFileSync(path.join(ROOT, "lib/counts.ts"), "utf8"));
check("lib/counts.ts reads no address query, random number or clock to send", !reads, reads?.[0]);

// ---- the site, and one receiver for every other host ---------------------------------------
let slowStyles = false;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".avif": "image/avif", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain", ".ico": "image/x-icon" };
const site = http.createServer(async (q, r) => {
  if (q.url.startsWith("/test-error.js")) return r.writeHead(200, { "content-type": "text/javascript" }).end('throw new Error("private-words")');
  let file = path.join(OUT, decodeURIComponent(new URL(q.url, "http://x").pathname));
  if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
  const found = existsSync(file);
  if (!found) file = path.join(OUT, "404.html");
  if (slowStyles && file.endsWith(".css")) await sleep(4500);
  r.writeHead(found ? 200 : 404, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
  r.end(readFileSync(file));
});
const tmp = mkdtempSync(path.join(tmpdir(), "counts-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem")], { stdio: "ignore" });
let log = []; // every request to any other host
const receiver = https.createServer({ key: readFileSync(path.join(tmp, "k.pem")), cert: readFileSync(path.join(tmp, "c.pem")) }, (q, r) => {
  let body = "";
  q.on("data", (d) => (body += d));
  q.on("end", () => {
    log.push({ host: q.headers.host, url: q.url, method: q.method, headers: q.headers, body });
    r.writeHead(q.url.startsWith("/m/") ? 204 : 200, { "access-control-allow-origin": q.headers.origin ?? "*", "content-type": /gtag/.test(q.url) ? "text/javascript" : "text/html" });
    r.end();
  });
});
const listen = (s) => new Promise((ok) => s.listen(0, "127.0.0.1", () => ok(s.address().port)));
const BASE = `http://127.0.0.1:${await listen(site)}`;
const PORT = await listen(receiver);

// ---- Chrome ----------------------------------------------------------------------------------
const chromePath = [process.env.CHROME_PATH, "/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
if (!chromePath) {
  console.error("test-counts: no Chrome found; set CHROME_PATH");
  process.exit(1);
}
const chrome = spawn(chromePath, [
  "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--disable-background-networking", "--disable-component-update", "--disable-default-apps", "--disable-sync",
  "--ignore-certificate-errors", `--host-resolver-rules=MAP * 127.0.0.1:${PORT}, EXCLUDE 127.0.0.1`, `--user-data-dir=${path.join(tmp, "profile")}`, "--remote-debugging-port=0", "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });
// However this ends, Chrome goes too.
process.on("exit", () => {
  chrome.kill("SIGKILL");
  try {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // a temporary folder: the system clears it
  }
});
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => process.exit(1));
setTimeout(() => {
  console.error("test-counts: gave up after 7 minutes");
  process.exit(1);
}, 420_000).unref();
const wsUrl = await new Promise((ok, no) => {
  let err = "";
  chrome.stderr.on("data", (d) => {
    err += d;
    const m = /DevTools listening on (ws:\S+)/.exec(err);
    if (m) ok(m[1]);
  });
  chrome.on("exit", () => no(new Error(`Chrome did not start: ${err.slice(-500)}`)));
});
const ws = new WebSocket(wsUrl);
await new Promise((ok) => ws.addEventListener("open", ok));
const calls = new Map();
let lastId = 0;
ws.addEventListener("message", ({ data }) => {
  const m = JSON.parse(data);
  const c = calls.get(m.id);
  if (!c) return;
  calls.delete(m.id);
  if (m.error) c.no(new Error(m.error.message));
  else c.ok(m.result);
});
const cdp = (method, params = {}, sessionId) =>
  new Promise((ok, no) => {
    calls.set(++lastId, { ok, no });
    ws.send(JSON.stringify({ id: lastId, method, params, sessionId }));
  });

/** A new visitor: own storage. opts: store (localStorage before the first page), script (runs before every page), gpc, css, size [w, h], clock (the date it is). */
async function visitor(opts = {}) {
  log = [];
  const { browserContextId } = await cdp("Target.createBrowserContext");
  const tab = async () => {
    const { targetId } = await cdp("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
    const run = async (expression) => {
      const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
      if (r.exceptionDetails) throw new Error(`${expression.slice(0, 120)}: ${r.exceptionDetails.exception?.description}`);
      return r.result.value;
    };
    const until = async (expression, what) => {
      for (let i = 0; i < 100; i++) {
        if (await run(expression).catch(() => false)) return;
        await sleep(100);
      }
      throw new Error(`waited 10 s for ${what}`);
    };
    const size = ([width, height]) => cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
    await cdp("Page.enable", {}, sessionId);
    await size(opts.size ?? [1280, 900]);
    // Counts how often the page looks at the referring address, and keeps presses on links to other sites here.
    await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
      window.__referrerReads = 0;
      const d = Object.getOwnPropertyDescriptor(Document.prototype, "referrer");
      Object.defineProperty(Document.prototype, "referrer", { configurable: true, get() { window.__referrerReads++; return d.get.call(this); } });
      window.addEventListener("click", (e) => { const a = e.target.closest?.("a[href]"); if (a && a.origin !== location.origin) e.preventDefault(); });
      ${opts.clock ? `{ const now = Date.now, off = ${opts.clock} - now(); Date.now = () => now() + off; }` : ""}
      ${opts.script ?? ""}
      ${opts.gpc ? 'Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true });' : ""}
      if (${JSON.stringify(opts.css ?? "")}) document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = ${JSON.stringify(opts.css ?? "")}; document.head.append(s); });
      if (location.origin === ${JSON.stringify(BASE)} && !localStorage.getItem("test-seeded")) { localStorage.setItem("test-seeded", "1"); for (const [k, v] of Object.entries(${JSON.stringify(opts.store ?? {})})) localStorage.setItem(k, v); }
    })()` }, sessionId);
    return {
      run,
      size,
      async go(url, referrer, ready) {
        // Leaves the page first, so an address that differs only after # is loaded anew too.
        await cdp("Page.navigate", { url: "about:blank" }, sessionId);
        await cdp("Page.navigate", { url: BASE + url, referrer, referrerPolicy: "unsafeUrl" }, sessionId);
        // The switch names its state only once the page's scripts run: nothing below passes on a dead page.
        await until(ready ?? (ON ? '/: o(n|ff)/.test(document.querySelector("footer [data-counts-switch]")?.innerText)' : 'document.readyState === "complete" && !!document.querySelector("footer")'), `${url} to be ready`);
        await sleep(1200);
      },
      async press(label) {
        await run(`(() => { const b = [...document.querySelectorAll("dialog button, section button, footer button")].find((x) => x.textContent.trim() === ${JSON.stringify(label)} && x.getClientRects().length); if (!b) throw new Error("no button " + ${JSON.stringify(label)}); b.click(); })()`);
        await sleep(400);
      },
      async link(href) {
        await run(`(() => { let a = document.querySelector('a[href^=${JSON.stringify(href)}]'); if (!a) { a = document.createElement("a"); a.href = ${JSON.stringify(href)}; document.querySelector("footer").append(a); } a.click(); })()`);
        await sleep(400);
      },
      state: () => run('document.querySelector("footer [data-counts-switch]").innerText.replace(/\\s+/g, " ")'),
      referrerReads: () => run("window.__referrerReads"),
    };
  };
  const first = await tab();
  /** Ends the visit, after a last look at what it left in the browser. */
  const done = async (name, ...want) => {
    await stored(first, name, want);
    await cdp("Target.disposeBrowserContext", { browserContextId });
  };
  return { tab, first, done };
}

const VALUE = { choice: /^\{"choice":"(granted|denied)","at":\d{13}\}$/, off: /^\d{13}$/, click: /^\{"kind":"gclid","id":"TESTONLY_0123456789abcdef","at":\d{13}\}$/ };
/** The browser holds exactly these entries, of these shapes, and nothing anywhere else. */
async function stored(t, name, want) {
  const { local, other } = await t.run(`(async () => ({
    local: Object.entries(localStorage).filter(([k]) => k !== "test-seeded"),
    other: [...Object.keys(sessionStorage), document.cookie, ...(await indexedDB.databases()).map((d) => d.name), ...(self.caches ? await caches.keys() : [])].filter(Boolean),
  }))()`);
  const kinds = local.map(([k, v]) => {
    const kind = k === OLD_KEY || k === UNDATED_KEY ? "old" : k === OFF_KEY ? "off" : k === CLICK_KEY ? "click" : k.startsWith(KEYS) ? "choice" : k;
    return kind === "old" || VALUE[kind]?.test(v) ? kind : `${k}=${v}`;
  });
  check(`${name}: stored: ${want.join(", ") || "nothing"}`, !other.length && kinds.sort().join() === [...want].sort().join(), JSON.stringify([local, other]));
}

const HEADERS = /^(host|connection|content-length|content-type|accept|accept-encoding|accept-language|origin|user-agent|priority|pragma|cache-control|dnt|sec-[a-z-]+)$/;
/** Everything sent so far to the shop's receiver, or to a counting address anywhere, whole, is exactly this, in this order, and clicks ad click records. */
function sent(name, want, clicks = 0) {
  const got = log.filter((r) => r.url.includes("/m/count"));
  const wrong = got.filter((r, i) => {
    const extra = Object.keys(r.headers).find((h) => !HEADERS.test(h));
    return extra || r.host !== HOST || r.url !== "/m/count" || r.method !== "POST" || r.headers["content-type"] !== "text/plain" || r.headers.origin !== BASE || r.body !== JSON.stringify({ v: 1, site: SITE_ID, keys: want[i] });
  });
  const click = log.filter((r) => r.host === HOST && r.url === "/m/click" && r.method === "POST");
  const strange = log.filter((r) => {
    if (got.includes(r)) return false;
    if (click.includes(r)) return click.length !== clicks;
    return r.host === HOST || (r.method !== "GET" && r.headers.origin === BASE) || (r.url + r.body).includes("private-words");
  });
  const show = (r) => `${r.method} ${r.host}${r.url} ${r.body} ${Object.keys(r.headers).filter((h) => !HEADERS.test(h)).join(",")}`;
  check(name, got.length === want.length && !wrong.length && !strange.length && click.length === clicks, `want ${JSON.stringify(want)}\n     got  ${[...got, ...strange].map(show).join("\n          ") || "nothing"}`);
}
const choice = (c, days = 0) => JSON.stringify({ choice: c, at: Date.now() - days * DAY });
const google = () => log.some((r) => r.host === "www.googletagmanager.com");
const WA = "https://wa.me/4";
const REF = "https://www.google.com/search?q=private-words";
const AD_LANDING = "/?gclid=TESTONLY_0123456789abcdef&gad_source=1&gad_campaignid=99&utm_source=google&utm_campaign=private-words";

if (!ON) {
  const v = await visitor();
  const t = v.first;
  await t.go("/");
  const words = await t.run("document.body.innerText");
  await t.press("Accept");
  await t.link(WA);
  sent("counts off for the shop: nothing is sent", []);
  check("counts off for the shop: no words about them in the notice or footer", !WORDS.test(words) && !/visitor counts/i.test(words));
  await t.go(POLICY);
  check(`counts off for the shop: no words about them on ${POLICY}`, !/visitor counts|on by default/i.test(await t.run("document.body.innerText")));
  await v.done("counts off for the shop", "choice");
} else {
  // From an ad: the same requests as anyone, nothing about the ad.
  let v = await visitor({ size: [375, 812] });
  let t = v.first;
  await t.go(AD_LANDING, REF);
  const first = ["notice:shown", "page:/", "dev:phone", "src:search"];
  check("the notice says that visits are counted by default", WORDS.test(await t.run('document.querySelector("dialog[open]")?.innerText ?? ""')));
  sent("first visit from an ad: one request, no ad data", [first]);
  check("before an answer nothing goes to Google's tag", !google());
  await t.press("Accept");
  await t.link(WA);
  await t.link("tel:");
  await t.link("https://www.treatwell.co.uk/");
  await t.link("https://maps.google.com/");
  const pressed = ["whatsapp", "phone", "treatwell", "map"].map((k) => [`btn:${k}@/`]);
  sent("Accept, then the four kinds of button", [first, ["notice:accept"], ...pressed], 1);
  await stored(t, "Accept after an ad", ["choice", "click"]);
  check("Accept loads Google's tag", google());
  // A second tab rejects: the first one stops too, and stays stopped when the stored answer disappears.
  const t2 = await v.tab();
  await t2.go(POLICY);
  const more = [`page:${POLICY}`, "dev:phone"];
  sent("second tab: its page, no source", [first, ["notice:accept"], ...pressed, more], 1);
  await t2.press("Cookie settings");
  await t2.press("Reject");
  await stored(t, "Reject in a second tab", ["choice"]);
  await t.link(WA);
  await t2.link(WA);
  await t2.run(`localStorage.removeItem(${JSON.stringify(await t2.run(`Object.keys(localStorage).find((k) => k.startsWith(${JSON.stringify(KEYS)}))`))})`);
  await sleep(300);
  await t.link(WA);
  await t2.link(WA);
  sent("Reject in one tab: both stop, also after the stored answer disappears", [first, ["notice:accept"], ...pressed, more], 1);
  check("Reject: the switch says why", /because you chose Reject in Cookie settings/.test(await t.state()), await t.state());
  await v.done("the answer taken away again");

  // Reject at once, then go on. A link from another site.
  v = await visitor();
  t = v.first;
  await t.go("/", "https://example.org/private-words");
  await t.press("Reject");
  await t.link(WA);
  await t.go("/terms/");
  await t.link(WA);
  sent("Reject: no last request, nothing after", [["notice:shown", "page:/", "dev:desktop", "src:other"]]);
  await v.done("Reject", "choice");

  // Nothing before the words could be read, and the referring address is not looked at either.
  for (const [name, css] of [["not rendered", "dialog,section{display:none!important}"], ["invisible", "dialog,dialog *,section,section *{visibility:hidden!important}"]]) {
    v = await visitor({ css });
    t = v.first;
    await t.go("/", REF);
    await t.link(WA);
    sent(`notice ${name}: nothing is sent`, []);
    check(`notice ${name}: the referring address is not read`, (await t.referrerReads()) === 0);
    await v.done(`notice ${name}`);
  }

  // The browser's privacy signal wins over everything, Accept included.
  v = await visitor({ gpc: true });
  t = v.first;
  await t.go(AD_LANDING, REF);
  await t.press("Accept");
  await t.link(WA);
  // Accept is still a yes to the ad click record, which is not a count.
  sent("Global Privacy Control: no count, even after Accept", [], 1);
  check("Global Privacy Control: the referring address is not read", (await t.referrerReads()) === 0);
  check("Global Privacy Control: the switch says why", /Global Privacy Control/.test(await t.state()), await t.state());
  await v.done("Global Privacy Control, Accept after an ad", "choice", "click");

  // The visitor's own switch, in another tab too.
  v = await visitor();
  t = v.first;
  await t.go("/");
  await t.press("Accept");
  const t3 = await v.tab();
  await t3.go("/terms/");
  await t3.press("Turn off visitor counts");
  const before = [["notice:shown", "page:/", "dev:desktop"], ["notice:accept"], ["page:/terms/", "dev:desktop"]];
  await t.link(WA);
  await t3.link(WA);
  await t.go("/");
  await t.link(WA);
  sent("switched off in one tab: both stop, also after a reload", before);
  await t.press("Cookie settings");
  await t.press("Accept");
  await t.link(WA);
  sent("Accept while switched off: still silent", before);
  check("Accept while switched off: still off", /You turned them off in this browser/.test(await t.state()), await t.state());
  await t.go("/");
  await t.link(WA);
  sent("Accept while switched off, after a reload: still silent", before);
  await stored(t, "Accept while switched off", ["choice", "off"]);
  await t.press("Turn on visitor counts");
  await t.link(WA);
  sent("switched on again: only what comes next", [...before, ["btn:whatsapp@/"]]);
  await v.done("switched on again", "choice");

  // A Reject given to older words: asked again, not counted until a new answer or the switch.
  v = await visitor({ store: { [OLD_KEY]: choice("denied", 100) } });
  t = v.first;
  for (const again of ["", ", also after a reload"]) {
    await t.go("/terms/", again ? undefined : REF);
    await t.link(WA);
    sent(`Reject under older words${again}: asked again, nothing is sent`, []);
    check(`Reject under older words${again}: notice open, the switch says why`, WORDS.test(await t.run("document.body.innerText")) && /under another version of our cookie notice\. Turn on/.test(await t.state()), await t.state());
  }
  check("Reject under older words: the referring address is not read", (await t.referrerReads()) === 0);
  await stored(t, "Reject under older words", ["old"]);
  await t.press("Turn on visitor counts");
  await t.link(WA);
  await t.go("/terms/");
  sent("Reject under older words, then the switch: counted from there on", [["btn:whatsapp@/terms/"], ["notice:shown", "page:/terms/", "dev:desktop"]]);
  await v.done("Reject under older words, then the switch");
  v = await visitor({ store: { [OLD_KEY]: choice("denied", 100) } });
  t = v.first;
  await t.go("/");
  await t.press("Accept");
  await t.link(WA);
  sent("Reject under older words, then Accept: only what comes next", [["btn:whatsapp@/"]]);
  await v.done("Reject under older words, then Accept", "choice");
  v = await visitor({ store: { [OLD_KEY]: choice("denied", 183) } });
  await v.first.go("/");
  sent("Reject under older words, over 182 days ago: as a first visit", [["notice:shown", "page:/", "dev:desktop"]]);
  await v.done("Reject under older words, over 182 days ago");
  // An error on the page: that there was one, not what it said. A slow page: that it was slow, not how slow.
  v = await visitor();
  t = v.first;
  await t.go("/");
  await t.press("Accept");
  const fail = () => t.run('new Promise((r) => { const s = document.createElement("script"); s.src = "/test-error.js?" + document.scripts.length; s.onload = r; document.head.append(s); })');
  await fail();
  await fail();
  await sleep(300);
  const upToError = [["notice:shown", "page:/", "dev:desktop"], ["notice:accept"], ["err:/"]];
  sent("script errors: one key, once, without the message", upToError);
  slowStyles = true;
  await t.go("/");
  for (let i = 0; i < 80 && !log.some((r) => r.body.includes("slow")); i++) await sleep(100);
  await sleep(500);
  slowStyles = false;
  sent("slow page: one key, without the time", [...upToError, ["page:/", "dev:desktop"], ["slow:/"]]);
  await v.done("error and slow page", "choice");

  // The notice crashes: nothing is counted without it, and what the visitor turned off stays off.
  const CRASH = `{ const p = HTMLDialogElement.prototype, show = p.showModal; Object.defineProperty(p, "showModal", { configurable: true, get() { if (window.__crash) { window.__crashed = true; throw new Error("test"); } return show; } }); }`;
  for (const [name, store, left] of [["first visit", {}, []], ["Reject under older words", { [OLD_KEY]: choice("denied", 100) }, ["old"]], ["switched off", { [OFF_KEY]: String(Date.now()) }, ["off"]]]) {
    v = await visitor({ store, script: `window.__crash = true; ${CRASH}` });
    t = v.first;
    await t.go("/", REF, "window.__crashed");
    await t.link(WA);
    sent(`notice crashed, ${name}: nothing is sent`, []);
    await stored(t, `notice crashed, ${name}`, left);
    await t.run("window.__crash = false");
    await t.press("Cookie settings");
    await sleep(800);
    await t.link(WA);
    sent(`notice crashed, ${name}, then started again: ${left.length ? "still nothing" : "counted once its words were seen"}`, left.length ? [] : [["page:/", "dev:desktop", "src:search"], ["btn:whatsapp@/"]]);
    if (left.length) check(`notice crashed, ${name}: the switch is still off`, /: off/.test(await t.state()), await t.state());
    await v.done(`notice crashed, ${name}, then started again`, ...left);
  }
  v = await visitor({ script: CRASH });
  t = v.first;
  await t.go("/");
  await t.press("Accept");
  await t.run("window.__crash = true");
  await t.press("Cookie settings");
  await t.link(WA);
  await t.link("tel:");
  check("notice crashed after Accept: it did crash", await t.run("window.__crashed === true"));
  sent("notice crashed after Accept: nothing more is sent", [["notice:shown", "page:/", "dev:desktop"], ["notice:accept"]]);
  await t.run("window.__crash = false");
  await t.press("Cookie settings");
  await t.press("Accept");
  await t.link(WA);
  const again = [["notice:shown", "page:/", "dev:desktop"], ["notice:accept"], ["btn:whatsapp@/"]];
  sent("notice started again after Accept: only what comes next, no second page view", again);
  await t.run("window.__crash = true");
  await t.press("Cookie settings");
  await t.press("Turn off visitor counts");
  await t.run("window.__crash = false");
  await t.press("Cookie settings");
  await t.press("Accept");
  await t.link(WA);
  sent("switched off while the notice was gone: off also once it runs again", again);
  await v.done("switched off while the notice was gone", "choice", "off");

  // An address that does not exist is never sent.
  v = await visitor();
  await v.first.go("/private-words/someone?email=a@example.org");
  sent("not found: the fixed name, never the typed address", [["notice:shown", "page:/404/", "dev:desktop", "err:/404/"]]);
  await v.done("not found");

  // Small screens: both answers in view and equal; the words count as shown only once scrolled to their end.
  v = await visitor({ size: [320, 480] });
  t = v.first;
  for (const [url, box] of [["/", "dialog[open]"], [POLICY, "section[tabindex='-1']"]]) {
    log = [];
    await t.size([320, 320]);
    await t.go(url);
    if (url === "/") {
      sent("320x320: words not read to the end, nothing is sent", []);
      check("320x320: more text is announced", await t.run(`document.querySelector("${box}").hasAttribute("data-more")`));
    }
    for (const size of [[320, 480], [320, 568], [667, 320], [375, 667]]) {
      await t.size(size);
      await sleep(250);
      const bad = await t.run(`(() => {
        const [a, r] = ["Accept", "Reject"].map((l) => [...document.querySelectorAll("${box} button")].find((b) => b.textContent.trim() === l));
        const seen = (b) => { const c = b.getBoundingClientRect(); return c.top >= 0 && c.bottom <= innerHeight && [c.top + 3, c.bottom - 3].every((y) => b.contains(document.elementFromPoint(c.left + c.width / 2, y))); };
        const [x, y] = [a, r].map((b) => b.getBoundingClientRect());
        return !seen(a) ? "Accept out of view" : !seen(r) ? "Reject out of view" : Math.abs(x.width - y.width) > 1 || Math.abs(x.height - y.height) > 1 || Math.abs(x.top - y.top) > 1 || x.height < 44 ? "not equal: " + JSON.stringify([x, y]) : "";
      })()`);
      check(`${url} ${size.join("x")}: Accept and Reject in view, equal, 44 px`, !bad, bad);
    }
  }
  // The notice's own link to the switch: usable there without answering first.
  for (const size of [[320, 480], [320, 568], [375, 667]]) {
    await t.size(size);
    await t.go(`${POLICY}#visitor-counts`);
    // The page glides to the section: measure once it has stopped.
    await t.run("(async () => { for (let still = 0, y = -1; still < 5; await new Promise((r) => setTimeout(r, 100))) { still = scrollY === y ? still + 1 : 0; y = scrollY; } })()");
    const bad = await t.run(`(() => {
      const b = document.querySelector("#visitor-counts [data-counts-switch] button"), c = b.getBoundingClientRect();
      const over = [c.top + 3, c.bottom - 3].map((y) => document.elementFromPoint(c.left + c.width / 2, y)).find((e) => !b.contains(e));
      return over === undefined ? "" : JSON.stringify([c, over && over.outerHTML.slice(0, 200), over && over.getBoundingClientRect()]);
    })()`);
    check(`${POLICY}#visitor-counts ${size.join("x")}: the switch is not covered by the notice`, !bad, bad);
  }
  log = [];
  await t.size([320, 320]);
  await t.go("/");
  await t.run('(async () => { const w = document.querySelector("dialog[open] [role=group]"); for (let y = 0; y <= w.scrollHeight; y += 30) { w.scrollTop = y; await new Promise((r) => setTimeout(r, 30)); } })()');
  await sleep(600);
  sent("320x320: counted once the words were scrolled to their end", [["notice:shown", "page:/", "dev:phone"]]);
  await v.done("small screens, no answer");
}

console.log(failed ? `\ntest-counts: ${failed} failed` : `\ntest-counts OK (visitor counts ${ON ? "on" : "off"})`);
process.exit(failed ? 1 : 0);
