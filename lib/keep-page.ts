/**
 * Runs in <head> (app/layout.tsx), before React. If one of the page's own script files does not load, it asks for it once
 * more, at another address ("?again"), because Safari answers the same one from its memory. If that fails too, the page stays as the server sent it: every link and WhatsApp button is a plain <a href>, and
 * nothing in it is hidden, because only the running app hides parts to reveal them (it sets "js" on <html>, nobody else).
 *
 * React must not hear that a file failed, or loaded with something else in it, or it would replace the page with an
 * error; so the events stop here. A file that arrives counts by what it does, not by its event. next.config.mjs keeps
 * webpack's own two-minute limit from reporting it later. A stylesheet still on its way holds this script back, so files
 * that failed before it ran are looked up, where the browser tells. Files that load after the page (data-webpack) are
 * not touched. Without the app, Back to an address the app had put there would change only the address: load it.
 */
const guard = `(function(d){var path=location.pathname,asked={};
function again(u){if(asked[u])return;asked[u]=1;var n=d.createElement("script");n.src=u+"?again";n.async=true;n.setAttribute("data-again","");d.head.appendChild(n)}
function ours(s){return s&&s.tagName==="SCRIPT"&&s.src.indexOf("/_next/static/")>0&&!s.hasAttribute("data-webpack")}
function on(e){var s=e.target;if(!ours(s))return;e.stopImmediatePropagation();if(e.type==="error"&&!s.hasAttribute("data-again"))again(s.src)}
d.addEventListener("error",on,true);d.addEventListener("load",on,true);
[].forEach.call(d.scripts,function(s){var r=ours(s)&&performance.getEntriesByName(s.src)[0];if(r&&r.responseStatus>=400)again(s.src)});
addEventListener("popstate",function(){if(location.pathname!==path&&!d.documentElement.classList.contains("js"))location.reload()})})(document)`;

export const KEEP_PAGE = guard.replace(/\n/g, "");
