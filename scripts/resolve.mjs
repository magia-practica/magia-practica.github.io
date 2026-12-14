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

export function siteUrlFor(repo) {
  const url = repo.homepage && repo.homepage.trim() ? repo.homepage.trim() : `${SITE_BASE}/${repo.name}/`;
  return url.endsWith("/") ? url : `${url}/`;
}

async function probe(fetch, url) {
  try {
    const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(TIMEOUT_MS) });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

const absolute = (value, base) => {
  try { return new URL(value, base).href; } catch { return null; }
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
