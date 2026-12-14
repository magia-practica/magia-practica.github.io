// Turns a repo, its site's HTML and its latest release into the data one card needs.
// Every field walks a fallback chain, so a missing tag or a dead site never drops an app.
import { parseMeta } from "./meta.mjs";
import { SITE_BASE, PLATFORM_TOPICS, TIMEOUT_MS } from "./config.mjs";

/**
 * @typedef {{
 *   repo: string, name: string, pitch: string, image: string|null,
 *   monogram: {letter: string, hue: number}, siteUrl: string, repoUrl: string,
 *   releasesUrl: string|null, version: string|null, releasedAt: string|null,
 *   platforms: string[]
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
  return {
    repo: repo.name,
    name,
    pitch,
    image,
    monogram: { letter: [...name][0]?.toUpperCase() ?? "?", hue: monogramHue(name) },
    siteUrl,
    repoUrl: repo.html_url,
    releasesUrl: release ? `${repo.html_url}/releases` : null,
    version: release?.tag_name ?? null,
    releasedAt: release?.published_at ?? null,
    platforms: PLATFORM_TOPICS.filter((t) => topics.includes(t)),
  };
}
