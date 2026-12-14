// Decides which sites to visit for hero capture, and which picture each app ends up with.
//
// Media chain: pm:hero URL → live snapshot (html + box) + poster → still screenshot → app.image → nothing.

/** @typedef {{x:number,y:number,width:number,height:number}} Box */
/** @typedef {{video: string|null, poster: string|null, image: string|null, html: string|null, box: Box|null}} Media */
/** @typedef {{html?: string, box?: Box, poster?: string, still?: string, error?: string}} ManifestEntry */

const VIDEO = /\.(mp4|webm)$/i;

/** One entry per app whose hero is not a ready-made URL; selector null means "still only". */
export function planCaptures(apps) {
  return apps
    .filter((a) => a.hero?.kind !== "url")
    .map((a) => ({ repo: a.repo, siteUrl: a.siteUrl, selector: a.hero?.kind === "selector" ? a.hero.selector : null }));
}

const NONE = { html: null, box: null };

/** @returns {Media} */
function chooseMedia(app, entry = {}) {
  if (app.hero?.kind === "url") {
    if (VIDEO.test(app.hero.url)) {
      const poster = entry.still ?? app.image ?? null;
      return { video: app.hero.url, poster, image: poster, ...NONE };
    }
    return { video: null, poster: null, image: app.hero.url, ...NONE };
  }
  if (entry.html && entry.box && entry.poster) {
    return { video: null, poster: entry.poster, image: entry.poster, html: entry.html, box: entry.box };
  }
  return { video: null, poster: null, image: entry.still ?? app.image ?? null, ...NONE };
}

export function attachMedia(app, entry) {
  return { ...app, media: chooseMedia(app, entry) };
}
