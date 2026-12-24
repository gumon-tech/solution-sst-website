/**
 * Runs first in <head> (app/layout.tsx), before the page's own script files can fail. If one of them does not load, it
 * asks for it once more. If that fails too, the page stays as the server sent it: every link and WhatsApp button is a
 * plain <a href>, so it still works, and parts that wait for a script to appear are shown. React must not hear of the
 * failure (the event stops here), or it would replace the page with an error. next.config.mjs keeps webpack's own
 * two-minute limit from doing that later. Files that load after the page (data-webpack) are not touched.
 */
export const KEEP_PAGE = `addEventListener("error",function(e){var s=e.target,d=document,n;if(!s||s.tagName!=="SCRIPT"||s.src.indexOf("/_next/static/")<0||s.hasAttribute("data-webpack"))return;e.stopImmediatePropagation();if(s.hasAttribute("data-again")){d.documentElement.classList.remove("js")}else{n=d.createElement("script");n.src=s.src;n.async=true;n.setAttribute("data-again","");d.head.appendChild(n)}},true)`;
