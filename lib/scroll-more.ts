// For a box whose text scrolls above a fixed row of buttons (the cookie notice on small screens).
// Marks the box while its text needs scrolling (data-scrolls) and while more follows below (data-more), so
// the styles can show it, and lets the keyboard scroll the text. Returns the undo.
export function watchScroll(text: HTMLElement): () => void {
  const box = text.parentElement;
  const update = () => {
    const hidden = text.scrollHeight - text.clientHeight;
    box?.toggleAttribute("data-scrolls", hidden > 1);
    box?.toggleAttribute("data-more", hidden - text.scrollTop > 1);
    if (hidden > 1) text.tabIndex = 0;
    else text.removeAttribute("tabindex");
  };
  update();
  text.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
  ro?.observe(text);
  return () => {
    text.removeEventListener("scroll", update);
    window.removeEventListener("resize", update);
    ro?.disconnect();
  };
}
