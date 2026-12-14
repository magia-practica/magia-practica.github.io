// Decides which sites to visit for hero capture, and which picture each app ends up with.
//
// Media chain: pm:hero URL → recorded video + poster → still screenshot → app.image → nothing.

/** @typedef {{video: string|null, poster: string|null, image: string|null}} Media */
/** @typedef {{video?: string, poster?: string, still?: string, error?: string}} ManifestEntry */

const VIDEO = /\.(mp4|webm)$/i;

/** One entry per app whose hero is not a ready-made URL; selector null means "still only". */
export function planCaptures(apps) {
  return apps
    .filter((a) => a.hero?.kind !== "url")
    .map((a) => ({ repo: a.repo, siteUrl: a.siteUrl, selector: a.hero?.kind === "selector" ? a.hero.selector : null }));
}

/** @returns {Media} */
function chooseMedia(app, entry = {}) {
  if (app.hero?.kind === "url") {
    if (VIDEO.test(app.hero.url)) {
      const poster = entry.still ?? app.image ?? null;
      return { video: app.hero.url, poster, image: poster };
    }
    return { video: null, poster: null, image: app.hero.url };
  }
  if (entry.video && entry.poster) return { video: entry.video, poster: entry.poster, image: entry.poster };
  return { video: null, poster: null, image: entry.still ?? app.image ?? null };
}

export function attachMedia(app, entry) {
  return { ...app, media: chooseMedia(app, entry) };
}
