// Builds a self-contained, script-free copy of a page that shows only its hero element.
//
// `snapshotPage` runs inside the page (page.evaluate), so it must not use anything from this
// module's scope. The page's layout is kept as it is: every element that is neither the hero, inside
// it, nor one of its ancestors is hidden with visibility (not removed), so the hero lands on exactly
// the box it had, and sibling selectors and media queries still apply when the copy is shown in a
// 1280×800 frame. App sites are treated as untrusted: scripts, event handlers, javascript: URLs and
// meta refreshes are removed, and hidden media loses its source so it is never downloaded.

/** Applied to the copy's root by the hub's slideshow; reduced motion applies it unconditionally. */
export const PAUSE_CSS =
  "html.pm-paused *,html.pm-paused *::before,html.pm-paused *::after{animation-play-state:paused!important;transition:none!important}" +
  "@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-play-state:paused!important;transition:none!important}}";

/**
 * @param {{selector: string, siteUrl: string, pauseCss: string}} arg
 * @returns {{html: string, box: {x:number,y:number,width:number,height:number}} | {error: string}}
 */
export function snapshotPage({ selector, siteUrl, pauseCss }) {
  let hero;
  try { hero = document.querySelector(selector); } catch { return { error: `invalid selector: ${selector}` }; }
  if (!hero) return { error: "not found" };
  const r = hero.getBoundingClientRect();
  const box = { x: r.x, y: r.y, width: r.width, height: r.height };

  const live = document.documentElement;
  const copy = live.cloneNode(true);
  // Pair every live element with its copy (same structure, same document order).
  const walk = (root) => { const out = [root]; const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT); while (w.nextNode()) out.push(w.currentNode); return out; };
  const liveEls = walk(live), copyEls = walk(copy);
  const ancestors = new Set();
  for (let n = hero.parentElement; n; n = n.parentElement) ancestors.add(n);

  const MEDIA = new Set(["img", "video", "audio", "source", "track"]);
  // Never kept anywhere: they run code or embed other documents.
  const BANNED = new Set(["script", "noscript", "base", "iframe", "frame", "frameset", "object", "embed", "applet", "portal"]);
  const URL_ATTRS = ["href", "src", "action", "formaction", "xlink:href", "data"];
  // URL parsing strips C0 controls/spaces at the ends and tabs/newlines anywhere, so compare that way.
  const isJsUrl = (v) => /^javascript:/i.test(v.replace(/[\u0000- ]/g, ""));
  const drop = [];
  liveEls.forEach((el, i) => {
    const c = copyEls[i];
    for (const a of [...c.attributes]) {
      if (/^on/i.test(a.name) || a.name.toLowerCase() === "srcdoc") c.removeAttribute(a.name);
      else if (URL_ATTRS.includes(a.name.toLowerCase()) && isJsUrl(a.value)) c.removeAttribute(a.name);
    }
    // localName: SVG and MathML elements keep their case, so tagName === "SCRIPT" would miss them.
    const tag = c.localName.toLowerCase();
    if (BANNED.has(tag)) { drop.push(c); return; }
    if (tag === "meta" && (c.hasAttribute("http-equiv") || c.getAttribute("name") === "color-scheme")) { drop.push(c); return; }
    if (tag === "link" && !/\b(stylesheet|preconnect)\b/i.test(c.getAttribute("rel") || "")) { drop.push(c); return; }
    if (el.closest("head")) return;
    const kept = el === hero || hero.contains(el) || ancestors.has(el);
    if (kept) {
      // Loose text directly inside an ancestor would still show: wrap it in a hidden span.
      if (ancestors.has(el)) {
        for (const t of [...c.childNodes]) {
          if (t.nodeType !== Node.TEXT_NODE || !t.nodeValue.trim()) continue;
          const span = document.createElement("span");
          span.style.setProperty("visibility", "hidden", "important");
          t.replaceWith(span); span.append(t);
        }
      }
      return;
    }
    c.style.setProperty("visibility", "hidden", "important");
    if (MEDIA.has(tag)) for (const a of ["src", "srcset", "poster", "data", "srcdoc"]) c.removeAttribute(a);
  });
  drop.forEach((n) => n.remove());

  const head = copy.querySelector("head") ?? copy.insertBefore(document.createElement("head"), copy.firstChild);
  // The main defence, added after the walk (which drops every http-equiv): even opened directly,
  // outside the hub's sandbox, the copy can't run script, embed objects or frames, or submit forms.
  const csp = document.createElement("meta");
  csp.setAttribute("http-equiv", "Content-Security-Policy");
  csp.setAttribute("content", "script-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'");
  const baseEl = document.createElement("base");
  baseEl.setAttribute("href", siteUrl);
  const scheme = document.createElement("meta");
  scheme.setAttribute("name", "color-scheme");
  scheme.setAttribute("content", "light");
  head.prepend(csp, baseEl, scheme);
  const style = document.createElement("style");
  style.textContent = `${pauseCss}html,body{overflow:hidden!important}`;
  head.append(style);
  return { html: "<!DOCTYPE html>\n" + copy.outerHTML, box };
}
