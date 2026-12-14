// Fills site/template.html: cinema hero slides and rail, bento tiles, optional tap band.
// Every value from a site or the API is escaped here, so nothing an app site says can
// inject markup into the hub. URLs were already limited to http(s) in resolve.mjs.
import { SITE_BASE, SHOW_TAP_BAND } from "./config.mjs";

const PLATFORM_LABELS = { macos: "macOS", windows: "Windows", linux: "Linux" };
const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
const e = escapeHtml;

const accentStyle = (app) => `--a:${e(app.accent)};--ai:${e(app.accentInk)}`;
const monogram = (app) =>
  `<span class="monogram" style="--h:${Number(app.monogram.hue) | 0}" aria-hidden="true">${e(app.monogram.letter)}</span>`;

function price(app) {
  if (!app.price) return "";
  const kind = app.pricing === "open-source" ? "free" : app.pricing ?? "paid";
  return `<span class="price ${e(kind)}">${e(app.price)}</span>`;
}

function buttons(app) {
  return app.actions.map((a, i) => i === 0
    ? `<a class="btn p" style="${accentStyle(app)}" href="${e(a.url)}">${e(a.label)}</a>`
    : `<a class="btn s" href="${e(a.url)}">${e(a.label)}</a>`).join("");
}

/** A 1280×800 sandboxed frame of the app's own hero, clipped to its box. The script sets src. */
function live(m) {
  const n = (v) => Number(v) || 0;
  const { x, y, width, height } = m.box;
  return `<div class="live" style="--w:${n(width)};--h:${n(height)};--x:${n(x)};--y:${n(y)}">` +
    `<img src="${e(m.poster)}" alt="" decoding="async">` +
    `<iframe data-src="${e(m.html)}" sandbox="allow-same-origin" width="1280" height="800" title="" aria-hidden="true" tabindex="-1" inert></iframe></div>`;
}

function stage(app, i) {
  const m = app.media;
  if (m.html && m.box) return live(m);
  if (m.video) {
    const poster = m.poster ? ` poster="${e(m.poster)}"` : "";
    return `<video muted playsinline loop preload="${i === 0 ? "metadata" : "none"}"${poster} aria-hidden="true"><source src="${e(m.video)}" type="video/mp4"></video>`;
  }
  if (m.image) return `<img src="${e(m.image)}" alt="" ${i === 0 ? "" : 'loading="lazy" '}decoding="async">`;
  return monogram(app);
}

function slide(app, i) {
  return `<div class="slide${i === 0 ? " on" : ""}" data-slide="${i}"${i === 0 ? "" : " hidden"} style="${accentStyle(app)}">
  <div class="stage">${stage(app, i)}</div>
  <div class="cap">
    <div class="who"><h2><a href="${e(app.siteUrl)}">${e(app.name)}</a></h2>${price(app)}<p>${e(app.headline)}</p></div>
    <div class="acts">${buttons(app)}</div>
  </div>
</div><!--/slide-->`;
}

const rail = (apps) =>
  apps.map((a, i) => `<a href="#app-${e(a.repo)}" data-i="${i}"${i === 0 ? ' class="on" aria-current="true"' : ""}>${e(a.name)}</a>`).join("");

function tile(app, i) {
  const pic = app.media.poster ?? app.media.image;
  const art = pic ? `<img src="${e(pic)}" alt="" loading="lazy" decoding="async">` : monogram(app);
  const icon = app.image ? `<img class="icon" src="${e(app.image)}" alt="" width="28" height="28" loading="lazy">` : "";
  const platforms = app.platforms.length
    ? `<span class="platforms">${e(app.platforms.map((p) => PLATFORM_LABELS[p] ?? p).join(" · "))}</span>` : "";
  const version = app.version
    ? `<span class="version"><b>${e(app.version)}</b>${app.releasedAt ? ` · ${e(DATE.format(new Date(app.releasedAt)))}` : ""}</span>` : "";
  const brew = app.brew
    ? `<div class="brew"><code>${e(app.brew)}</code><button type="button" class="copy" data-copy="${e(app.brew)}" aria-label="Copy the install command">Copy</button></div>` : "";
  const meta = platforms || version ? `<div class="meta">${platforms}${version}</div>` : "";
  return `<article class="tile${i < 2 ? " big" : ""}" id="app-${e(app.repo)}" style="${accentStyle(app)}">
  <a class="pic" href="${e(app.siteUrl)}" tabindex="-1" aria-hidden="true">${art}</a>
  <div class="body">
    <h3>${icon}<a href="${e(app.siteUrl)}">${e(app.name)}</a>${price(app)}</h3>
    <p>${e(i < 2 ? app.pitch : app.headline)}</p>
    <div class="acts">${buttons(app)}</div>
    ${brew}${meta}
  </div>
</article>`;
}

const TAP_BAND = `<section class="tapband">
  <div><h2>Get everything with Homebrew</h2><p>One tap for every Magia Practica app.</p></div>
  <div class="brew"><code>brew tap magia-practica/tap</code><button type="button" class="copy" data-copy="brew tap magia-practica/tap" aria-label="Copy the tap command">Copy</button></div>
</section>`;

export function renderPage(apps, template, { now, showTapBand = SHOW_TAP_BAND }) {
  return template
    .replace("<!--HERO-SLIDES-->", () => apps.map(slide).join("\n"))
    .replace("<!--HERO-RAIL-->", () => rail(apps))
    .replace("<!--TILES-->", () => apps.map(tile).join("\n"))
    .replace("<!--TAPBAND-->", () => (showTapBand ? TAP_BAND : ""))
    .replaceAll("<!--YEAR-->", String(now.getUTCFullYear()))
    .replaceAll("<!--BASE-->", SITE_BASE);
}
