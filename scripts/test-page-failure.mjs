// The page when its own script files fail, in a real browser. Run after `next build`:
//   node scripts/test-page-failure.mjs        (Node 22 or later and Chrome; CHROME_PATH if Chrome is elsewhere)
// Serves out/ here with one file broken at a time; no other host can be reached. Whatever breaks, nobody may see Next's
// bare "Application error": the page the server sent stays (lib/keep-page.ts), or the shop's own fallback shows
// (components/ErrorFallback.tsx). Neither may ask anything of another host or store anything.
// Shop-neutral: only "This shop" differs. No dependencies: it drives Chrome over its own debugging protocol.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ---- This shop -----------------------------------------------------------------------
/** The WhatsApp source tag of the fallback's button. */
const FALLBACK_TAG = "E";
/** How every WhatsApp message ends on a visit from an advert, or "". */
const AD_TAG = " [web-AD]";
/** A visit on which components/AdSource.tsx, part of the layout, throws. */
const CRASH = { url: "/?gclid=TESTONLY_0123456789abcdef", script: `{ const add = document.addEventListener; document.addEventListener = function (type, ...a) { if (type === "contextmenu") throw new Error("test"); return add.call(this, type, ...a); }; }` };
/** A page linked from the home page, and what makes components/Accordion.tsx on it throw. */
const NEXT = "/faq/";
const PAGE_CRASH = `{ const real = window.matchMedia; window.matchMedia = (q) => { if (location.pathname.endsWith("/faq/") && q.includes("1280px")) throw new Error("test"); return real.call(window, q); }; }`;
// ----------------------------------------------------------------------------------------

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "out");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n     ${JSON.stringify(detail)}`}`);
}
const startup = (page) => [...new Set([...readFileSync(path.join(OUT, page, "index.html"), "utf8").matchAll(/<script src="([^"]*\/_next\/static\/[^"]+\.js)"[^>]*async/g)].map((m) => m[1]))];

// ---- the site, with one file broken --------------------------------------------------------------
/** { file, how, times }: broken for the first `times` requests of the page, or always. */
let broken = null;
let asked = []; // every request, in order
let queries = []; // what each of them had after "?"
let slowStyles = 0; // ms every stylesheet takes
const HOW = {
  "not found": (r) => r.writeHead(404, { "content-type": "text/html" }).end("<!DOCTYPE html><title>Not found</title>"),
  "wrong content": (r) => r.writeHead(200, { "content-type": "text/javascript" }).end(""),
  "a web page": (r) => r.writeHead(200, { "content-type": "text/html" }).end("<!DOCTYPE html><title>Sign in to the network</title>"),
};
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain", ".jpg": "image/jpeg", ".png": "image/png" };
/** A site under a path (GitHub Pages without a domain) is served at that path. */
const PREFIX = startup("").at(0).split("/_next/")[0];
const site = http.createServer((q, r) => {
  const url = decodeURIComponent(new URL(q.url, "http://x").pathname);
  asked.push(url);
  queries.push(new URL(q.url, "http://x").search);
  if (url === broken?.file && asked.filter((u) => u === url).length <= (broken.times ?? Infinity)) return HOW[broken.how](r);
  let file = path.join(OUT, url.slice(PREFIX.length));
  if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!existsSync(file)) return r.writeHead(404).end();
  if (slowStyles && file.endsWith(".css")) return void setTimeout(() => r.writeHead(200, { "content-type": "text/css", "cache-control": "no-store" }).end(readFileSync(file)), slowStyles);
  r.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" }).end(readFileSync(file));
});
await new Promise((ok) => site.listen(Number(process.env.PORT ?? 0), "127.0.0.1", ok));
const BASE = `http://127.0.0.1:${site.address().port}`;

// ---- Chrome ------------------------------------------------------------------------------------------
const chromePath = [process.env.CHROME_PATH, "/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
if (!chromePath) throw new Error("no Chrome found; set CHROME_PATH");
const profile = mkdtempSync(path.join(tmpdir(), "page-"));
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
  console.error("test-page-failure: gave up after 10 minutes");
  process.exit(1);
}, 600_000).unref();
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
let counted = []; // visitor counts (lib/counts.ts): none may go out from a page that does not run
let opened = []; // links to other places that the browser really followed
ws.addEventListener("message", ({ data }) => {
  const m = JSON.parse(data);
  if (m.method === "Network.requestWillBeSent" && /^https?:/.test(m.params.request.url) && !m.params.request.url.startsWith(BASE)) (m.params.request.url.endsWith("/m/count") ? counted : sent).push(`${m.params.request.method} ${m.params.request.url}`);
  if (m.method === "Page.windowOpen" || (m.method === "Page.frameRequestedNavigation" && !m.params.url.startsWith(BASE))) opened.push(m.params.url);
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

/** React runs the page. */
const WORKS = `Object.keys(document.querySelector("footer") ?? {}).some((k) => k.startsWith("__react"))`;

/** A new visitor. script: runs before every page. */
async function visitor(url, { script = "", size = [1280, 900], phoneNet = false } = {}) {
  sent = [];
  counted = [];
  asked = [];
  queries = [];
  opened = [];
  const { browserContextId } = await cdp("Target.createBrowserContext");
  const { targetId } = await cdp("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  const run = async (expression) => {
    const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(`${expression.slice(0, 120)}: ${r.exceptionDetails.exception?.description}`);
    return r.result.value;
  };
  const until = async (test) => {
    for (let i = 0; i < (phoneNet ? 400 : 60); i++) {
      if (typeof test === "function" ? test() : await run(test).catch(() => false)) return true;
      await sleep(100);
    }
    return false;
  };
  await cdp("Page.enable", {}, sessionId);
  await cdp("Network.enable", {}, sessionId);
  await cdp("Emulation.setDeviceMetricsOverride", { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false }, sessionId);
  // Regular 3G: 100 ms, 750 kbit/s.
  if (phoneNet) await cdp("Network.emulateNetworkConditions", { offline: false, latency: 100, downloadThroughput: 93_750, uploadThroughput: 31_250 }, sessionId);
  // Limits of a minute or more pass at once, up to a day.
  const source = `if (location.origin === ${JSON.stringify(BASE)}) {
    { const real = window.setTimeout; window.setTimeout = (fn, ms, ...a) => real(fn, ms >= 60000 && ms < 86400000 ? 800 : ms, ...a); }
    ${script}
  }`;
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source }, sessionId);
  await cdp("Page.navigate", { url: BASE + PREFIX + url }, sessionId);
  await until(`document.readyState === "complete"`);
  return {
    run,
    until,
    /** A real press on the first visible match, which must be on top at that place. false if it is not. */
    async press(selector, text = "") {
      const at = await run(`(async () => {
        const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.textContent.includes(${JSON.stringify(text)}));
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
        path: location.pathname,
        error: /application error/i.test(document.body.innerText),
        heading: document.querySelector("h1")?.textContent.trim() ?? null,
        fallback: !!document.querySelector("[data-error-fallback]"),
        layout: !!document.querySelector("footer"),
        whatsApp: [...document.querySelectorAll('a[href^="https://wa.me/"]')].map((a) => a.href),
        phone: document.querySelectorAll('a[href^="tel:"]').length,
        hidden: [...document.querySelectorAll("body *")].filter((e) => e.textContent.trim() && getComputedStyle(e).opacity === "0" && !e.closest("[aria-hidden=true]")).length,
        works: ${WORKS},
        stored: Object.keys(localStorage).concat(Object.keys(sessionStorage), document.cookie || []),
      })`),
    async shot(name) {
      if (!process.env.SHOTS) return;
      mkdirSync(process.env.SHOTS, { recursive: true });
      const { data } = await cdp("Page.captureScreenshot", { format: "png" }, sessionId);
      writeFileSync(path.join(process.env.SHOTS, `${name}-${size[0]}.png`), Buffer.from(data, "base64"));
    },
    end: () => cdp("Target.disposeBrowserContext", { browserContextId }),
  };
}

const loads = (p) => asked.filter((u) => u === PREFIX + p).length;
const FALLBACK = "[data-error-fallback]";
/** The shop's own fallback: its ways to reach the shop that are set, a working button, nothing sent. */
async function fallback(v, name, { layout }) {
  const p = await v.page();
  check(`${name}: the shop's fallback, ${layout ? "header and footer stay" : "in place of the whole page"}`, p.fallback && !p.error && p.layout === layout && !!p.heading, p);
  const links = await v.run(`[...document.querySelectorAll('${FALLBACK} a')].map((a) => decodeURIComponent(a.href))`);
  check(`${name}: WhatsApp and phone as the shop has set them`, links.length === normal.kinds.length && links.every((l, i) => (normal.kinds[i] === "wa" ? l.endsWith(` [web-${FALLBACK_TAG}]`) && l.split("?")[0] === normal.number : /^tel:\+?\d+$/.test(l))) && !/null|undefined/.test(await v.run(`document.querySelector('${FALLBACK}').innerText`)), links);
  if (normal.kinds.includes("wa")) check(`${name}: WhatsApp can be pressed`, (await v.press(`${FALLBACK} a[href^="https://wa.me/"]`)) && opened.some((u) => u.startsWith("https://wa.me/")));
  check(`${name}: nothing sent or stored`, !counted.length && !sent.length && !p.stored.length, [sent, p.stored]);
}

// ---- everything works ------------------------------------------------------------------------------------
let v = await visitor("/");
await v.until(WORKS);
await sleep(500);
const first = await v.page();
check("working: page and scripts", first.works && !first.error && !first.fallback && !!first.heading, first);
check("working: every script file asked for once", startup("").every((f) => loads(f.slice(PREFIX.length)) === 1));
const normal = {
  heading: first.heading,
  whatsApp: first.whatsApp.length,
  kinds: [first.whatsApp.length ? "wa" : "", first.phone ? "tel" : ""].filter(Boolean),
  number: first.whatsApp[0]?.split("?")[0],
};
await v.end();

const short = (file) => path.basename(file).replace(/-[0-9a-f]{16}/, "");

// ---- a startup file is missing ------------------------------------------------------------------------------
for (const file of startup("")) {
  const name = `startup file ${short(file)} missing`;
  broken = { file, how: "not found" };
  v = await visitor("/");
  await v.until(() => asked.filter((u) => u === file).length > 1);
  await sleep(1800);
  const p = await v.page();
  check(`${name}: the page stays, all of it in view`, !p.error && !p.fallback && p.heading === normal.heading && p.whatsApp.length === normal.whatsApp && !p.hidden, p);
  if (normal.whatsApp && !(await v.run(`!!document.querySelector("dialog[open]")`))) check(`${name}: WhatsApp can be pressed`, (await v.press('a[href^="https://wa.me/"]')) && opened.some((u) => u.startsWith("https://wa.me/")));
  // Safari answers the same address from its memory, a "not found" too.
  check(`${name}: the second try has another address`, new Set(queries.filter((_, i) => asked[i] === file)).size === 2);
  check(`${name}: asked for twice, no more; nothing sent or stored`, asked.filter((u) => u === file).length === 2 && !counted.length && !sent.length && !p.stored.length, [asked.filter((u) => u === file).length, sent, p.stored]);
  await v.end();
  broken = { file, how: "not found", times: 1 };
  v = await visitor("/");
  check(`${name} once: the page works after the second try`, await v.until(WORKS));
  await v.end();
}

// ---- a startup file arrives with something else in it: the whole page in view, or the fallback --------------------------
/** The page, or the fallback in its place: a way on, all of it in view, nothing sent or stored. */
async function usable(name) {
  const p = await v.page();
  check(`${name}: page or fallback, all in view`, !p.error && !!p.heading && !p.hidden && (p.fallback || (p.heading === normal.heading && p.whatsApp.length === normal.whatsApp)), p);
  if (normal.whatsApp && !(await v.run(`!!document.querySelector("dialog[open]")`))) check(`${name}: WhatsApp can be pressed`, (await v.press('a[href^="https://wa.me/"]')) && opened.some((u) => u.startsWith("https://wa.me/")));
  check(`${name}: nothing sent or stored`, !counted.length && !sent.filter((r) => !r.includes("//wa.me/")).length && !p.stored.length, [sent, p.stored]);
}
for (const file of startup("")) {
  for (const how of ["wrong content", "a web page"]) {
    broken = { file, how };
    v = await visitor("/");
    await sleep(1500);
    await usable(`startup file ${short(file)}, ${how}`);
    await v.end();
  }
}

// ---- a startup file is missing before the stylesheet is there, which holds the guard back -------------------------------
const pageFile = startup("").find((f) => f.includes("/app/page-"));
const layoutFile = startup("").find((f) => f.includes("/app/layout-"));
for (const ms of [100, 1000]) {
  slowStyles = ms;
  for (const file of [pageFile, layoutFile]) {
    broken = { file, how: "not found" };
    v = await visitor("/");
    await sleep(1800);
    await usable(`styles ${ms} ms late, ${short(file)} missing`);
    check(`styles ${ms} ms late, ${short(file)} missing: asked for twice`, asked.filter((u) => u === file).length === 2);
    await v.end();
    broken = { file, how: "not found", times: 1 };
    v = await visitor("/");
    check(`styles ${ms} ms late, ${short(file)} missing once: the page works after the second try`, await v.until(WORKS));
    await v.end();
  }
}
slowStyles = 0;
broken = { file: pageFile, how: "not found" };
v = await visitor("/", { phoneNet: true });
await v.until(() => asked.filter((u) => u === pageFile).length > 1);
await sleep(1500);
await usable("on 3G, the page's file missing");
await v.end();

// ---- a normal visit: what has been on the screen is never hidden again, and nothing moves ---------------------------------
broken = null;
const WATCH = `window.__flash = []; window.__moved = 0;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__moved += e.value))).observe({ type: "layout-shift", buffered: true });
  let painted = false; new PerformanceObserver(() => (painted = true)).observe({ type: "paint", buffered: true });
  (function look() { if (painted) for (const e of document.querySelectorAll("[data-reveal]")) { const r = e.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0 && r.height && getComputedStyle(e).opacity !== "1") window.__flash.push(getComputedStyle(e).opacity); } requestAnimationFrame(look); })();`;
for (const size of [[1280, 900], [375, 667]]) {
  for (const phoneNet of [false, true]) {
    v = await visitor("/", { size, script: WATCH, phoneNet });
    const works = await v.until(WORKS);
    await sleep(1200);
    const name = `normal visit at ${size[0]}${phoneNet ? " on 3G" : ""}`;
    check(`${name}: nothing on the screen is hidden at any moment`, works && !(await v.run("window.__flash.length")), await v.run("window.__flash.slice(0, 5)"));
    // A web font that arrives late on 3G moves a line a little (0.01 at most seen).
    const moved = await v.run("window.__moved");
    check(`${name}: nothing moves (layout shift ${moved.toFixed(4)})`, moved < 0.05);
    if (!phoneNet) {
      await v.run(`(async () => { for (let y = 0; y < document.body.scrollHeight; y += 200) { scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 60)); } })()`);
      await sleep(900);
      check(`${name}: every part has appeared after scrolling`, !(await v.run(`[...document.querySelectorAll("[data-reveal]")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().left < innerWidth && getComputedStyle(e).opacity !== "1").length`)));
    }
    await v.end();
  }
}

// ---- something throws -------------------------------------------------------------------------------------------
broken = null;
for (const size of [[1280, 900], [375, 667]]) {
  v = await visitor(CRASH.url, { script: CRASH.script, size });
  await v.until(`!!document.querySelector("${FALLBACK}")`);
  await sleep(300);
  await v.shot("global");
  await fallback(v, `layout crashed at ${size[0]}`, { layout: false });
  check(`layout crashed at ${size[0]}: nothing wider than the screen`, await v.run("document.documentElement.scrollWidth <= innerWidth"));
  await v.end();
}

// ---- the next page's file is missing, after a press on a link ---------------------------------------------------------
const nextFile = startup(NEXT).find((f) => f.includes(`/app${NEXT}page-`));
/** Back brings the home page, not only its address. */
const back = async (name) => {
  await v.run("history.back()");
  await v.until(`location.pathname === ${JSON.stringify(PREFIX + "/")} && document.querySelector("h1")?.textContent.trim() === ${JSON.stringify(normal.heading)}`);
  const b = await v.page();
  check(`${name}: Back brings the page before`, b.path === PREFIX + "/" && b.heading === normal.heading && !b.error && !b.fallback, b);
};
const go = async ({ landing = "/", ...options } = {}) => {
  v = await visitor(landing, options);
  await v.until(WORKS);
  await sleep(500);
  if (await v.run(`!!document.querySelector("dialog[open]")`)) await v.press("dialog[open] button", "Reject");
  // The menu may be closed on a small screen: press the link itself.
  await v.run(`[...document.querySelectorAll("a[href]")].find((a) => a.pathname.replace(/\\/$/, "") === ${JSON.stringify((PREFIX + NEXT).replace(/\/$/, ""))}).click()`);
  await v.until(`location.pathname === ${JSON.stringify(PREFIX + NEXT)}`);
  await sleep(1800);
};
broken = { file: nextFile, how: "not found" };
await go();
let p = await v.page();
check(`${NEXT} file missing: that page is loaded the ordinary way, once`, p.path === PREFIX + NEXT && !p.error && !p.fallback && !!p.heading && !p.hidden && p.heading !== normal.heading && loads(NEXT) === 1, [p, loads(NEXT)]);
await back(`${NEXT} file missing`);
await v.end();

broken = { file: nextFile, how: "wrong content" };
for (const size of [[1280, 900], [375, 667]]) {
  await go({ size });
  p = await v.page();
  check(`${NEXT} file of wrong content at ${size[0]}: loaded once, no loop, no bare error`, p.path === PREFIX + NEXT && !p.error && !!p.heading && !p.hidden && loads(NEXT) === 1, [p, loads(NEXT)]);
  await back(`${NEXT} file of wrong content at ${size[0]}`);
  await v.end();
}

// What the first address said (an advert's click id) goes along on that load, and nothing is stored for it.
broken = { file: nextFile, how: "not found", times: 1 };
await go({ landing: "/?gclid=TESTONLY_0123456789abcdef" });
await v.until(WORKS);
p = await v.page();
check(`${NEXT} file missing once on a visit from an advert: loaded once, the click id still in the address`, p.path === PREFIX + NEXT && p.works && !!p.heading && !p.error && !p.fallback && loads(NEXT) === 1 && (await v.run("location.search")) === "?gclid=TESTONLY_0123456789abcdef", [p, loads(NEXT)]);
if (AD_TAG) check(`${NEXT} file missing once on a visit from an advert: the WhatsApp buttons still say so`, p.whatsApp.some((h) => decodeURIComponent(h).endsWith(AD_TAG)), p.whatsApp);
check(`${NEXT} file missing once on a visit from an advert: nothing sent, only the answer to the banner stored`, !sent.length && p.stored.every((k) => k.includes("consent")), [sent, p.stored]);
await back(`${NEXT} file missing once on a visit from an advert`);
await v.end();

// Loading the page again by itself must end: here the same failure is waiting after every load.
broken = null;
const LOAD_ERROR = PAGE_CRASH.replace('new Error("test")', 'Object.assign(new Error("test"), { name: "ChunkLoadError" })');
for (const landing of ["/", NEXT]) {
  if (landing === NEXT) v = await visitor(NEXT, { script: LOAD_ERROR });
  else await go({ script: LOAD_ERROR });
  await sleep(1500);
  p = await v.page();
  check(`${NEXT} fails after every load, from ${landing}: loaded once, then the fallback`, p.fallback && loads(NEXT) === 1, [p, loads(NEXT)]);
  await v.end();
}

// A page that throws on arrival: the fallback, header and footer stay, and its button loads the page again.
broken = null;
for (const size of [[1280, 900], [375, 667]]) {
  await go({ size, script: PAGE_CRASH });
  await v.until(`!!document.querySelector("${FALLBACK}")`);
  await sleep(300);
  await v.run(`document.querySelector("${FALLBACK}")?.scrollIntoView({ block: "center", behavior: "instant" })`);
  await v.shot("page");
  p = await v.page();
  check(`page crashed at ${size[0]}: the fallback, header stays`, p.fallback && p.layout && !p.error && !sent.length, [p, sent]);
  const before = loads(NEXT);
  check(`page crashed at ${size[0]}: the button loads the page again`, (await v.press(`${FALLBACK} button`)) && (await v.until(() => loads(NEXT) === before + 1)));
  await v.end();
}

console.log(failed ? `\ntest-page-failure: ${failed} failed` : "\ntest-page-failure OK");
process.exit(failed ? 1 : 0);
