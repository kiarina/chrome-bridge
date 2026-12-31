const HOST_ID = "chrome-bridge-repaint";
// A capture ends within seconds; a page never keeps the repaint after it.
const MAX_REPAINT_MS = 15_000;

let stop: (() => void) | undefined;

/**
 * Keeps one almost transparent pixel changing while a screenshot is taken.
 *
 * Chrome answers a capture with the next frame it draws. A still page in a
 * background tab or a minimized window may not draw one, which on Windows left
 * captures unanswered.
 */
export function setRepaint(active: boolean): void {
  stop?.();
  stop = undefined;
  if (!active) return;
  const host = document.createElement("div");
  host.id = HOST_ID;
  host.setAttribute("aria-hidden", "true");
  // Out of the page's layout, whatever its style sheets say about every element.
  host.style.cssText = [
    "all:initial",
    "position:fixed",
    "right:0",
    "bottom:0",
    "width:1px",
    "height:1px",
    "pointer-events:none",
  ]
    .map((rule) => `${rule}!important`)
    .join(";");
  // The shadow root keeps the changes from the page's own observers.
  const pixel = document.createElement("div");
  pixel.style.cssText =
    "position:fixed;right:0;bottom:0;width:1px;height:1px;" +
    "background:rgba(0,0,0,0.01);pointer-events:none;z-index:2147483647";
  host.attachShadow({ mode: "closed" }).append(pixel);
  document.documentElement.append(host);
  let on = false;
  const timer = window.setInterval(() => {
    on = !on;
    pixel.style.opacity = on ? "0.5" : "1";
  }, 50);
  const limit = window.setTimeout(() => setRepaint(false), MAX_REPAINT_MS);
  stop = () => {
    window.clearInterval(timer);
    window.clearTimeout(limit);
    host.remove();
  };
}
