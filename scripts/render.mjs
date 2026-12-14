// Fills site/template.html with one card per app. Every value from a site or the
// API is escaped here, so nothing an app site says can inject markup into the hub.
import { SITE_BASE } from "./config.mjs";

const PLATFORM_LABELS = { macos: "macOS", windows: "Windows", linux: "Linux" };
const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function art(app) {
  if (app.image) {
    return `<img class="art" src="${escapeHtml(app.image)}" alt="" width="64" height="64" loading="lazy" decoding="async">`;
  }
  return `<span class="monogram" style="--h:${Number(app.monogram.hue) | 0}" aria-hidden="true">${escapeHtml(app.monogram.letter)}</span>`;
}

function card(app) {
  const e = escapeHtml;
  const platforms = app.platforms.length
    ? `\n  <div class="platforms">${e(app.platforms.map((p) => PLATFORM_LABELS[p] ?? p).join(" · "))}</div>`
    : "";
  const released = app.releasedAt ? ` · ${e(DATE.format(new Date(app.releasedAt)))}` : "";
  const version = app.version ? `<span class="version"><b>${e(app.version)}</b>${released}</span>` : "<span></span>";
  return `<article class="app">
  ${art(app)}
  <h2><a href="${e(app.siteUrl)}">${e(app.name)}</a></h2>
  <p>${e(app.pitch)}</p>${platforms}
  <div class="foot">
    ${version}
    <span class="links"><a href="${e(app.siteUrl)}" aria-label="Visit the ${e(app.name)} site">Visit site →</a><a href="${e(app.releasesUrl ?? app.repoUrl)}">${app.releasesUrl ? "Releases" : "GitHub"}</a></span>
  </div>
</article>`;
}

export function renderPage(apps, template, { now }) {
  return template
    .replace("<!--APPS-->", () => apps.map(card).join("\n"))
    .replaceAll("<!--YEAR-->", String(now.getUTCFullYear()))
    .replaceAll("<!--BASE-->", SITE_BASE);
}
