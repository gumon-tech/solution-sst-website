// The page without its cookie banner, in a real browser. Run after `next build`:
//   node scripts/test-banner-failure.mjs        (Node 22 or later and Chrome; CHROME_PATH if Chrome is elsewhere)
// The banner is loaded after the page. If that fails (network, a file gone after a deploy) or the banner throws, the
// page, its phone and its WhatsApp links must stay, nothing may load from Google, no ad click may be stored or sent,
// and "Cookie settings" must try again. Serves out/ here with one file broken at a time; no other host can be reached.
// Shop-neutral. No dependencies: it drives Chrome over its own debugging protocol.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "out");
const AD_LANDING = "/?gclid=TESTONLY_0123456789abcdef";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n     ${JSON.stringify(detail)}`}`);
}

// ---- the files that load after the page, found by what is in them -----------------------------
const home = readFileSync(path.join(OUT, "index.html"), "utf8");
const late = (dir, re) => {
  const found = readdirSync(path.join(OUT, "_next/static", dir), { recursive: true })
    .map((f) => `/_next/static/${dir}/${f}`)
    .filter((f) => /\.(js|css)$/.test(f) && !home.includes(f) && re.test(readFileSync(path.join(OUT, f), "utf8")));
  if (found.length !== 1) throw new Error(`expected one late file in ${dir} with ${re}, found ${found.length}: ${found.join(" ")}`);
  return found[0];
};
const BANNER = late("chunks", /"closerequest"/);
const BANNER_CSS = late("css", /banner-rise/);
const CLICKREF = late("chunks", /clickref-v1\|/);
/** The browser's key for an answer to the current words. */
const KEY = `ads-consent:${/"ads-consent:"\.concat\("([^"]+)"\)|"ads-consent:([^"]+)"/.exec(readFileSync(path.join(OUT, BANNER), "utf8"))?.slice(1).find(Boolean)}`;

// ---- the site, with one file broken --------------------------------------------------------------
let broken = null; // { file, how }
let asked = 0; // times the page asked for the broken file (Chrome itself may repeat a lost connection)
const HOW = {
  "not found": (r) => r.writeHead(404, { "content-type": "text/html" }).end("<!DOCTYPE html><title>Not found</title>"),
  "connection lost": (r) => r.destroy(),
  "wrong content": (r) => r.writeHead(200, { "content-type": "text/javascript" }).end(""),
};
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain" };
const site = http.createServer((q, r) => {
  const url = decodeURIComponent(new URL(q.url, "http://x").pathname);
  if (url === broken?.file) return HOW[broken.how](r);
  let file = path.join(OUT, url);
  if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!existsSync(file)) return r.writeHead(404).end();
  r.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" }).end(readFileSync(file));
});
await new Promise((ok) => site.listen(Number(process.env.PORT ?? 0), "127.0.0.1", ok));
const BASE = `http://127.0.0.1:${site.address().port}`;

// ---- Chrome ------------------------------------------------------------------------------------------
const chromePath = [process.env.CHROME_PATH, "/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
if (!chromePath) throw new Error("no Chrome found; set CHROME_PATH");
const profile = mkdtempSync(path.join(tmpdir(), "banner-"));
const chrome = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--disable-background-networking", "--disable-component-update", "--disable-sync", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", `--user-data-dir=${profile}`, "--remote-debugging-port=0", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
process.on("exit", () => {
  chrome.kill("SIGKILL");
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // a temporary folder: the system clears it
  }
});
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => process.exit(1));
setTimeout(() => {
  console.error("test-banner-failure: gave up after 3 minutes");
  process.exit(1);
}, 180_000).unref();
const ws = new WebSocket(
  await new Promise((ok, no) => {
    let err = "";
    chrome.stderr.on("data", (d) => {
      const m = /DevTools listening on (ws:\S+)/.exec((err += d));
      if (m) ok(m[1]);
    });
    chrome.on("exit", () => no(new Error(`Chrome did not start: ${err.slice(-500)}`)));
  }),
);
await new Promise((ok) => ws.addEventListener("open", ok));
const calls = new Map();
let lastId = 0;
let sent = []; // requests of the page to any other host, apart from
let counted = []; // visitor counts (lib/counts.ts): they do not hang on Accept, but none may go out without a banner
ws.addEventListener("message", ({ data }) => {
  const m = JSON.parse(data);
  if (m.method === "Network.requestWillBeSent") {
    const { method, url } = m.params.request;
    if (url === BASE + broken?.file) asked++;
    else if (/^https?:/.test(url) && !url.startsWith(BASE)) (url.endsWith("/m/count") ? counted : sent).push(`${method} ${url}`);
  }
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

/** A new visitor on the home page from an ad. accepted: an Accept to the current words is stored. script: runs before the page. */
async function visitor({ accepted = false, script = "" } = {}) {
  sent = [];
  counted = [];
  asked = 0;
  const { browserContextId } = await cdp("Target.createBrowserContext");
  const { targetId } = await cdp("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  const run = async (expression) => {
    const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(`${expression.slice(0, 120)}: ${r.exceptionDetails.exception?.description}`);
    return r.result.value;
  };
  const until = async (expression) => {
    for (let i = 0; i < 100; i++) {
      if (typeof expression === "function" ? expression() : await run(expression).catch(() => false)) return true;
      await sleep(100);
    }
    return false;
  };
  await cdp("Page.enable", {}, sessionId);
  await cdp("Network.enable", {}, sessionId);
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  // Presses on links to other places are noted and stay on the page.
  const source = `if (location.origin === ${JSON.stringify(BASE)}) {
    window.__pressed = [];
    window.addEventListener("click", (e) => { const a = e.target.closest?.("a[href]"); if (a && a.origin !== location.origin) { e.preventDefault(); window.__pressed.push(a.href); } });
    ${accepted ? `localStorage.setItem(${JSON.stringify(KEY)}, JSON.stringify({ choice: "granted", at: Date.now() }));` : ""}
    ${script}
  }`;
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source }, sessionId);
  await cdp("Page.navigate", { url: BASE + AD_LANDING }, sessionId);
  await until(`document.readyState === "complete"`);
  return {
    run,
    until,
    /** A real press on the first visible match, which must be on top at that place. false if it is not. */
    async press(selector, text = "") {
      const at = await run(`(async () => {
        const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.getClientRects().length && e.textContent.includes(${JSON.stringify(text)}));
        if (!el) return null;
        el.scrollIntoView({ block: "center", behavior: "instant" });
        await new Promise((r) => setTimeout(r, 300));
        const c = el.getBoundingClientRect(), x = c.left + c.width / 2, y = c.top + c.height / 2;
        return el.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
      })()`);
      if (!at) return false;
      for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 }, sessionId);
      await sleep(300);
      return true;
    },
    page: () =>
      run(`({
        heading: document.querySelector("main h1")?.textContent ?? null,
        menu: document.querySelectorAll("header a[href]").length,
        phone: document.querySelectorAll('a[href^="tel:"]').length,
        whatsApp: [...document.querySelectorAll('a[href^="https://wa.me/"]')].map((a) => a.href),
        error: /application error/i.test(document.body.innerText),
      })`),
    stored: () => run(`Object.keys(localStorage).concat(document.cookie || []).sort()`),
    lastConsent: () => run(`[...(window.dataLayer ?? [])].filter((d) => d[0] === "consent").at(-1)?.[2].ad_storage ?? null`),
    end: () => cdp("Target.disposeBrowserContext", { browserContextId }),
  };
}

const NOTICE = "dialog[open]";
const SETTINGS = "footer button[data-cookie-settings]";
const WHATSAPP = 'main a[href^="https://wa.me/"]';
const isTag = (r) => r.startsWith("GET https://www.googletagmanager.com/gtag/js?id=AW-");
const isClick = (r) => r.startsWith("POST ") && r.endsWith("/m/click");

// ---- everything works -------------------------------------------------------------------------------------
let v = await visitor();
check("working: the banner is shown", await v.until(`!!document.querySelector("${NOTICE}")`));
await sleep(500);
/** The page as it must be with or without a banner, before an answer. */
const normal = await v.page();
check("working: heading, menu, phone and WhatsApp links with a tag", !!normal.heading && normal.menu > 0 && normal.phone > 0 && normal.whatsApp.length > 0 && normal.whatsApp.every((h) => decodeURIComponent(h).endsWith(" [web-AD]")) && !normal.error, normal);
check("working: nothing sent or stored before an answer", !sent.length && !(await v.stored()).length, [sent, await v.stored()]);
await v.press(`${NOTICE} button`, "Accept");
check("working: Accept loads the tag", (await v.until(() => sent.some(isTag))) && sent.length === 1, sent);
await v.until(`/\\[web-AD-\\w{8}\\]/.test(decodeURIComponent(document.querySelector('${WHATSAPP}').href))`);
await v.press(WHATSAPP);
check("working: after Accept a WhatsApp press sends the ad click once", sent.filter(isClick).length === 1, sent);
check("working: the answer and the ad click are stored", (await v.stored()).join() === ["ads-click", KEY].sort().join(), await v.stored());
await v.end();

/** The page is whole and usable, and nothing was taken for an Accept. */
async function whole(name, { accepted = false } = {}) {
  const now = await v.page();
  check(`${name}: heading, menu, phone and WhatsApp links as always`, JSON.stringify(now) === JSON.stringify(normal), now);
  const pressed = (await v.press(WHATSAPP)) && (await v.run("window.__pressed.at(-1)"));
  check(`${name}: a WhatsApp link can be pressed`, pressed === (await v.run(`document.querySelector('${WHATSAPP}')?.href ?? ""`)) && normal.whatsApp.includes(pressed), pressed);
  check(`${name}: nothing sent or counted, no consent or ad click stored`, !sent.length && !counted.length && (await v.stored()).join() === (accepted ? KEY : ""), [sent, counted, await v.stored()]);
}

// ---- the banner does not load --------------------------------------------------------------------------------
for (const how of Object.keys(HOW)) {
  const name = `banner ${how}`;
  broken = { file: BANNER, how };
  v = await visitor();
  await v.until(() => asked > 0);
  await sleep(500);
  await whole(name);
  await sleep(4500);
  check(`${name}: tried once more by itself, not again and again`, asked === 2, asked);
  await v.press(SETTINGS);
  check(`${name}: Cookie settings tries again`, asked === 3, asked);
  await whole(`${name}, after Cookie settings`);
  broken = null;
  await v.press(SETTINGS);
  check(`${name}: Cookie settings opens the banner once it loads`, await v.until(`!!document.querySelector("${NOTICE}")`));
  await v.end();
}

broken = { file: BANNER, how: "not found" };
v = await visitor({ accepted: true });
await v.until(() => asked > 0);
await sleep(500);
await whole("no banner, Accept stored earlier", { accepted: true });
broken = null;
check("no banner, Accept stored earlier: counts again once the banner loads by itself", await v.until(() => sent.some(isTag)), sent);
await v.end();

// Its styles alone: the browser's own box, plain, with both answers.
broken = { file: BANNER_CSS, how: "not found" };
v = await visitor();
check("banner styles not found: page as always, banner shown", (await v.until(`!!document.querySelector("${NOTICE}")`)) && asked > 0 && JSON.stringify(await v.page()) === JSON.stringify(normal), await v.page());
check("banner styles not found: Reject can be pressed", (await v.press(`${NOTICE} button`, "Reject")) && (await v.until(`!document.querySelector("${NOTICE}")`)) && !sent.length);
await v.end();

// ---- the ad click part does not load: the banner and the tag do not need it ------------------------------------
broken = { file: CLICKREF, how: "not found" };
v = await visitor({ accepted: true });
await v.until(() => asked > 0 && sent.some(isTag));
await sleep(300);
check("ad click part not found: page as always", asked > 0 && JSON.stringify(await v.page()) === JSON.stringify(normal), await v.page());
await v.press(WHATSAPP);
check("ad click part not found: no ad click sent", !sent.some(isClick), sent);
await v.end();
broken = null;

// ---- the banner throws while it renders ---------------------------------------------------------------------------
const CRASH = `window.__crash = true; { const p = HTMLDialogElement.prototype, show = p.showModal; Object.defineProperty(p, "showModal", { configurable: true, get() { if (window.__crash) { window.__crashed = true; throw new Error("test"); } return show; } }); }`;
v = await visitor({ script: CRASH });
await v.until("window.__crashed");
await sleep(500);
await whole("banner crashed");
await v.run("window.__crash = false");
await v.press(SETTINGS);
check("banner crashed: Cookie settings starts it again", await v.until(`!!document.querySelector("${NOTICE}")`));
await v.end();

v = await visitor({ accepted: true, script: CRASH });
await v.until(() => sent.some(isTag));
await v.until(`/\\[web-AD-\\w{8}\\]/.test(decodeURIComponent(document.querySelector('${WHATSAPP}').href))`);
await v.press(SETTINGS);
check("crashed after Accept: it did crash", await v.run("window.__crashed === true"));
counted = [];
await v.press(WHATSAPP);
const after = await v.page();
check("crashed after Accept: the page stays and the pressed link has no ad click code", !after.error && after.heading === normal.heading && normal.whatsApp.includes(await v.run("window.__pressed.at(-1)")), after);
check("crashed after Accept: no ad click or count sent, Google told no", !counted.length && !sent.some(isClick) && (await v.lastConsent()) === "denied", [sent, await v.lastConsent()]);
await v.end();

// Its first effect throws after it has granted consent, or while it adds the Google tag: consent goes back to denied.
for (const [name, script] of [
  ["listening for other tabs", `{ const add = window.addEventListener; window.addEventListener = function (type, ...a) { if (type === "storage") { window.__crashed = true; throw new Error("test"); } return add.call(this, type, ...a); }; }`],
  ["adding the Google tag", `{ const add = Node.prototype.appendChild; Node.prototype.appendChild = function (el) { if (String(el.src).includes("googletagmanager")) { window.__crashed = true; throw new Error("test"); } return add.call(this, el); }; }`],
]) {
  v = await visitor({ accepted: true, script });
  await v.until("window.__crashed");
  await sleep(500);
  await v.press(WHATSAPP);
  const now = await v.page();
  check(`crashed ${name}: the page stays, the pressed link has no ad click code`, !now.error && now.heading === normal.heading && normal.whatsApp.includes(await v.run("window.__pressed.at(-1)")), now);
  check(`crashed ${name}: Google told no, no conversion waiting, no ad click or count sent`, !counted.length && !sent.some(isClick) && (await v.run("window.__crashed")) && (await v.lastConsent()) === "denied" && !(await v.run(`[...window.dataLayer].some((d) => d[0] === "event")`)), [sent, await v.lastConsent()]);
  await v.end();
}

console.log(failed ? `\ntest-banner-failure: ${failed} failed` : "\ntest-banner-failure OK");
process.exit(failed ? 1 : 0);
