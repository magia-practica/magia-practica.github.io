// Turns a repo, its site's HTML and its latest release into the data one card needs.
// Every field walks a fallback chain, so a missing tag or a dead site never drops an app.
import { parseMeta } from "./meta.mjs";
import { SITE_BASE, PLATFORM_TOPICS, TIMEOUT_MS } from "./config.mjs";

/**
 * @typedef {{
 *   repo: string, name: string, pitch: string, image: string|null,
 *   monogram: {letter: string, hue: number}, siteUrl: string, repoUrl: string,
 *   releasesUrl: string|null, version: string|null, releasedAt: string|null,
 *   platforms: string[], price: string|null,
 *   pricing: "free"|"open-source"|"trial"|"paid"|null, headline: string,
 *   actions: {label: string, url: string}[], brew: string|null, accent: string,
 *   accentInk: string,
 *   hero: {kind: "url", url: string} | {kind: "selector", selector: string} | null
 * }} App
 */

const beforeColon = (s) => (s ? s.split(":")[0].trim() || null : null);
const titleCase = (repo) => repo.split(/[-_\s]+/).filter(Boolean)
  .map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

/** FNV-1a over the name's UTF-16 units, folded into a hue. */
export function monogramHue(name) {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % 360;
}

const isWeb = (u) => u.protocol === "https:" || u.protocol === "http:";

/** The app's site: its homepage if that is a usable http(s) URL, else its Pages path. */
export function siteUrlFor(repo) {
  const fallback = `${SITE_BASE}/${repo.name}/`;
  const raw = repo.homepage?.trim();
  if (!raw) return fallback;
  let url;
  try {
    // "example.com/app" has no scheme; treat it as https rather than a relative link.
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return fallback;
  }
  if (!isWeb(url)) return fallback;
  return url.href.endsWith("/") ? url.href : `${url.href}/`;
}

async function probe(fetch, url) {
  try {
    const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(TIMEOUT_MS) });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

/** Resolves an image reference against the site; only http(s) results are kept. */
const absolute = (value, base) => {
  try {
    const url = new URL(value, base);
    return isWeb(url) ? url.href : null;
  } catch {
    return null;
  }
};

/** "Label | URL", split on the last "|"; the URL must resolve to http(s). */
export function parseAction(value, siteUrl) {
  if (!value) return null;
  const at = value.lastIndexOf("|");
  if (at < 0) return null;
  const label = value.slice(0, at).trim();
  const url = absolute(value.slice(at + 1).trim(), siteUrl);
  return label && url ? { label, url } : null;
}

const INK_DARK = "#1f1a2e";

function luminance(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return null;
  const lin = (h) => {
    const c = parseInt(h, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(m[1]) + 0.7152 * lin(m[2]) + 0.0722 * lin(m[3]);
}

const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Text colour for a button filled with `accent`: whichever of white or dark ink contrasts more. */
export function accentInk(accent) {
  const L = luminance(accent);
  if (L === null) return "#ffffff";
  return contrast(L, luminance(INK_DARK)) > contrast(L, 1) ? INK_DARK : "#ffffff";
}

function hslHex(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** Untagged apps: hsl(hue 55% 45%), darkened until white text reaches 4.5:1. */
function fallbackAccent(hue) {
  let l = 0.45, hex = hslHex(hue, 0.55, l);
  while (contrast(luminance(hex), 1) < 4.5 && l > 0.1) hex = hslHex(hue, 0.55, (l -= 0.01));
  return hex;
}

const PRICINGS = ["free", "open-source", "trial", "paid"];
const MEDIA_EXT = /\.(png|jpe?g|webp|gif|mp4|webm)$/i;

function heroFrom(value, siteUrl) {
  if (!value) return null;
  if (MEDIA_EXT.test(value) || value.includes("/")) {
    const url = absolute(value, siteUrl);
    return url ? { kind: "url", url } : null;
  }
  return { kind: "selector", selector: value };
}

function pricingFrom(price, pricing) {
  if (!price) return null;
  if (PRICINGS.includes(pricing)) return pricing;
  return /^free\b/i.test(price) ? "free" : "paid";
}

/** @returns {Promise<App>} */
export async function resolveApp(repo, html, release, { fetch }) {
  const m = parseMeta(html ?? "");
  const siteUrl = siteUrlFor(repo);
  const name = m.applicationName ?? beforeColon(m.ogTitle) ?? beforeColon(m.title) ?? titleCase(repo.name);
  const pitch = m.ogDescription ?? m.description ?? (repo.description?.trim() || "");

  let image = null;
  // Icons first: the tile is 64px square, and og:image is often a wide screenshot.
  for (const candidate of [m.appleTouchIcon, m.icon, m.ogImage]) {
    if (candidate && (image = absolute(candidate, siteUrl))) break;
  }
  if (!image) {
    const guess = `${siteUrl}icon.png`;
    if (await probe(fetch, guess)) image = guess;
  }

  const topics = repo.topics ?? [];
  const pm = m.pm;
  const tagged = pm.platforms ? pm.platforms.toLowerCase().split(/\s+/) : null;
  const releasesUrl = release ? `${repo.html_url}/releases` : null;
  const hue = monogramHue(name);
  const accent = pm.accent && /^#[0-9a-f]{6}$/i.test(pm.accent) ? pm.accent : fallbackAccent(hue);
  const actions = [
    parseAction(pm.action, siteUrl) ?? { label: "Visit site", url: siteUrl },
    parseAction(pm.action2, siteUrl) ?? (releasesUrl ? { label: "Releases", url: releasesUrl } : null),
  ].filter(Boolean);
  return {
    repo: repo.name,
    name,
    pitch,
    image,
    monogram: { letter: [...name][0]?.toUpperCase() ?? "?", hue },
    siteUrl,
    repoUrl: repo.html_url,
    releasesUrl,
    version: release?.tag_name ?? null,
    releasedAt: release?.published_at ?? null,
    platforms: PLATFORM_TOPICS.filter((t) => (tagged ?? topics).includes(t)),
    price: pm.price,
    pricing: pricingFrom(pm.price, pm.pricing),
    headline: pm.headline ?? m.h1 ?? pitch,
    actions,
    brew: pm.brew,
    accent,
    accentInk: accentInk(accent),
    hero: heroFrom(pm.hero, siteUrl),
  };
}
