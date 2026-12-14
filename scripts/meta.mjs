// Pulls the handful of <head> tags the hub needs out of an app site's HTML.
// Tolerant on purpose: attribute order, quoting and tag case all vary.

const NAMED = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  copy: "©", reg: "®", trade: "™", hellip: "…", mdash: "—", ndash: "–",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
};
// Latin-1 letters: &eacute; &euml; &ntilde; &Aring; ...
const ACCENTS = { acute: "́", grave: "̀", circ: "̂", uml: "̈", tilde: "̃", ring: "̊", cedil: "̧" };

function named(name) {
  if (name in NAMED) return NAMED[name];
  const m = /^([a-zA-Z])(acute|grave|circ|uml|tilde|ring|cedil)$/.exec(name);
  if (m) return (m[1] + ACCENTS[m[2]]).normalize("NFC");
  return null;
}

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, body) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      try { return String.fromCodePoint(code); } catch { return whole; }
    }
    return named(body) ?? whole;
  });
}

function attrs(tag) {
  const out = {};
  const re = /([a-zA-Z_:][-\w:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  // Skip the tag name itself.
  const body = tag.replace(/^<\s*[a-zA-Z]+/, "").replace(/\/?>$/, "");
  for (const m of body.matchAll(re)) {
    out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  }
  return out;
}

const clean = (v) => {
  if (v == null) return null;
  const s = decodeEntities(v).replace(/\s+/g, " ").trim();
  return s === "" ? null : s;
};

// A tag up to its closing '>', skipping any '>' inside quoted attribute values.
const tagRe = (name) => new RegExp(`<${name}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, "gi");

export function parseMeta(input) {
  // Commented-out tags must not win over live ones.
  const html = input.replace(/<!--[\s\S]*?-->/g, "");
  const r = {
    applicationName: null, ogTitle: null, title: null, ogDescription: null,
    description: null, ogImage: null, appleTouchIcon: null, icon: null, h1: null,
    pm: {
      price: null, pricing: null, headline: null, action: null, action2: null,
      brew: null, platforms: null, accent: null, hero: null,
    },
  };
  const PM = { "pm:action-2": "action2" };
  const first = (key, value) => { if (r[key] === null) r[key] = clean(value); };

  for (const [tag] of html.matchAll(tagRe("meta"))) {
    const a = attrs(tag);
    const key = (a.property ?? a.name ?? "").toLowerCase();
    if (a.content === undefined) continue;
    if (key === "application-name") first("applicationName", a.content);
    else if (key === "og:title") first("ogTitle", a.content);
    else if (key === "og:description") first("ogDescription", a.content);
    else if (key === "og:image") first("ogImage", a.content);
    else if (key === "description") first("description", a.content);
    else if (key.startsWith("pm:")) {
      const field = PM[key] ?? key.slice(3);
      if (field in r.pm && r.pm[field] === null) r.pm[field] = clean(a.content);
    }
  }
  for (const [tag] of html.matchAll(tagRe("link"))) {
    const a = attrs(tag);
    if (!a.href) continue;
    const rels = (a.rel ?? "").toLowerCase().split(/\s+/);
    if (rels.includes("apple-touch-icon")) first("appleTouchIcon", a.href);
    else if (rels.includes("icon")) first("icon", a.href);
  }
  const t = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (t) first("title", t[1]);
  const h = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  if (h) first("h1", h[1].replace(/<[^>]*>/g, " "));
  return r;
}
