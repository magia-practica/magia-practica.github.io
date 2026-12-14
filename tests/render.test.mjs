import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderPage, escapeHtml } from "../scripts/render.mjs";
import { SITE_BASE } from "../scripts/config.mjs";

const template = readFileSync(new URL("../site/template.html", import.meta.url), "utf8");
const now = new Date("2026-12-13T12:00:00Z");
const app = (over = {}) => ({
  repo: "nag", name: "Nag", pitch: "Stays on screen.", headline: "The reminder that won’t take the hint.",
  image: "https://magia-practica.github.io/nag/icon.png", monogram: { letter: "N", hue: 42 },
  siteUrl: "https://magia-practica.github.io/nag/", repoUrl: "https://github.com/magia-practica/nag",
  releasesUrl: "https://github.com/magia-practica/nag/releases", version: "v1.0.2", releasedAt: "2026-12-13T22:58:30Z",
  platforms: [], price: "Free", pricing: "free",
  actions: [{ label: "Download free", url: "https://github.com/magia-practica/nag/releases/latest" }, { label: "Visit site", url: "https://magia-practica.github.io/nag/" }],
  brew: "brew install --cask magia-practica/tap/nag", accent: "#e0590f", accentInk: "#ffffff", hero: null,
  media: { video: null, poster: null, image: "https://magia-practica.github.io/nag/icon.png" },
  ...over,
});
const render = (apps, opts = {}) => renderPage(apps, template, { now, ...opts });
const blocks = (html, re) => [...html.matchAll(re)].map((m) => m[0]);
const slides = (html) => blocks(html, /<div class="slide[^"]*"[^>]*data-slide[\s\S]*?<!--\/slide-->/g);
const tiles = (html) => blocks(html, /<article class="tile[\s\S]*?<\/article>/g);
const three = () => [app({ repo: "a", name: "A" }), app({ repo: "b", name: "B" }), app({ repo: "c", name: "C" })];

test("escapeHtml escapes the five characters", () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`), "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
});

test("one slide and one tile per app, same order; first two tiles big", () => {
  const html = render(three());
  const s = slides(html), t = tiles(html);
  assert.equal(s.length, 3);
  assert.equal(t.length, 3);
  assert.match(s[0], />A</); assert.match(s[2], />C</);
  assert.match(t[0], /^<article class="tile big"[^>]*id="app-a"/);
  assert.match(t[1], /^<article class="tile big"[^>]*id="app-b"/);
  assert.match(t[2], /^<article class="tile"[^>]*id="app-c"/);
});

test("slide 0 visible without JS; others hidden", () => {
  const s = slides(render(three()));
  assert.match(s[0], /^<div class="slide on" data-slide="0"(?![^>]*hidden)/);
  assert.match(s[1], /^<div class="slide" data-slide="1" hidden/);
  assert.match(s[2], /hidden/);
});

test("no markers left behind", () => {
  assert.doesNotMatch(render([app()]), /<!--(HERO-SLIDES|HERO-RAIL|TILES|TAPBAND|YEAR|BASE)-->/);
});

test("video slide", () => {
  const media = { video: "media/nag.mp4", poster: "media/nag.jpg", image: "media/nag.jpg" };
  const s = slides(render([app({ media }), app({ repo: "b", media })]));
  assert.match(s[0], /<video [^>]*muted/);
  assert.match(s[0], /<video [^>]*playsinline/);
  assert.match(s[0], /<video [^>]*loop/);
  assert.match(s[0], /<video [^>]*poster="media\/nag\.jpg"/);
  assert.match(s[0], /<video [^>]*preload="metadata"/);
  assert.match(s[1], /<video [^>]*preload="none"/);
  assert.match(s[0], /<source src="media\/nag\.mp4" type="video\/mp4">/);
  for (const x of s) assert.doesNotMatch(x, /autoplay/);
});

test("live slide: sandboxed frame clipped to the hero box, poster behind", () => {
  const media = { video: null, poster: "media/nag.jpg", image: "media/nag.jpg", html: "media/nag-hero.html", box: { x: 600, y: 100, width: 400, height: 300 } };
  const [s] = slides(render([app({ media })]));
  assert.match(s, /<div class="live" style="--w:400;--h:300;--x:600;--y:100"/);
  assert.match(s, /<img [^>]*src="media\/nag\.jpg"/);
  const frame = s.match(/<iframe [^>]*>/)?.[0];
  assert.ok(frame, "has an iframe");
  assert.match(frame, /data-src="media\/nag-hero\.html"/);
  assert.match(frame, /sandbox="allow-same-origin"/);
  assert.match(frame, /width="1280"/);
  assert.match(frame, /height="800"/);
  assert.match(frame, /aria-hidden="true"/);
  assert.match(frame, /tabindex="-1"/);
  assert.match(frame, /title=""/);
  assert.match(frame, /\sinert[\s>]/, "inert: nothing inside the frame takes focus or clicks");
  assert.doesNotMatch(frame, /\ssrc=/, "src is set by the script, never in markup");
  assert.doesNotMatch(s, /allow-scripts|allow-top-navigation/);
  assert.ok(s.indexOf("<img") < s.indexOf("<iframe"), "poster first, frame on top");
});

test("live slide box values are numbers only", () => {
  const media = { video: null, poster: "p.jpg", image: "p.jpg", html: "h.html", box: { x: "1;color:red", y: 2, width: 3, height: "4" } };
  const [s] = slides(render([app({ media })]));
  assert.match(s, /style="--w:3;--h:4;--x:0;--y:2"/);
  assert.doesNotMatch(s, /color:red/);
});

test("tiles never show live heroes: poster only", () => {
  const media = { video: null, poster: "media/nag.jpg", image: "media/nag.jpg", html: "media/nag-hero.html", box: { x: 0, y: 0, width: 10, height: 10 } };
  const [t] = tiles(render([app({ media })]));
  assert.doesNotMatch(t, /<iframe/);
  assert.match(t, /<img [^>]*src="media\/nag\.jpg"/);
});

test("image slide and monogram slide", () => {
  const [img] = slides(render([app({ media: { video: null, poster: null, image: "media/rc.jpg" } })]));
  assert.match(img, /<img [^>]*src="media\/rc\.jpg"[^>]*alt=""/);
  const [mono] = slides(render([app({ media: { video: null, poster: null, image: null }, monogram: { letter: "S", hue: 217 } })]));
  assert.match(mono, /class="monogram"[^>]*>S</);
  assert.doesNotMatch(mono, /<img|<video/);
});

test("price badge", () => {
  const html = (o) => render([app(o)]);
  assert.match(tiles(html({ pricing: "trial", price: "14-day trial · $5 once" }))[0], /<span class="price trial">14-day trial · \$5 once<\/span>/);
  assert.match(slides(html({ pricing: "paid", price: "$5" }))[0], /class="price paid"/);
  assert.match(tiles(html({ pricing: "free", price: "Free" }))[0], /class="price free"/);
  assert.match(tiles(html({ pricing: "open-source", price: "Free · open source" }))[0], /class="price free"/);
  assert.doesNotMatch(html({ price: null, pricing: null }), /class="price/);
});

test("actions", () => {
  const [s] = slides(render([app()]));
  assert.match(s, /<a class="btn p" style="--a:#e0590f;--ai:#ffffff" href="https:\/\/github\.com\/magia-practica\/nag\/releases\/latest">Download free<\/a>/);
  assert.match(s, /<a class="btn s" href="https:\/\/magia-practica\.github\.io\/nag\/">Visit site<\/a>/);
  const [one] = tiles(render([app({ actions: [{ label: "Visit site", url: "https://x.test/" }] })]));
  assert.equal(blocks(one, /class="btn /g).length, 1);
});

test("brew: tile has code + copy button; hero caption has none", () => {
  const html = render([app()]);
  assert.match(tiles(html)[0], /<code>brew install --cask magia-practica\/tap\/nag<\/code>/);
  assert.match(tiles(html)[0], /<button type="button" class="copy" data-copy="brew install --cask magia-practica\/tap\/nag"/);
  assert.doesNotMatch(slides(html)[0], /<code>/);
  assert.doesNotMatch(tiles(render([app({ brew: null })]))[0], /<code>/);
});

test("tile shows version line and platforms", () => {
  const [t] = tiles(render([app({ platforms: ["macos", "linux"] })]));
  assert.match(t, /class="version"[\s\S]*v1\.0\.2[\s\S]*Dec 13, 2026/);
  assert.match(t, /class="platforms"[^>]*>macOS · Linux</);
  const [bare] = tiles(render([app({ version: null, releasedAt: null, platforms: [] })]));
  assert.doesNotMatch(bare, /class="version"|class="platforms"/);
});

test("tiles never autoplay video: poster, else image", () => {
  const [withVideo] = tiles(render([app({ media: { video: "media/nag.mp4", poster: "media/nag.jpg", image: "media/nag.jpg" } })]));
  assert.doesNotMatch(withVideo, /<video/);
  assert.match(withVideo, /<img [^>]*src="media\/nag\.jpg"/);
  const [still] = tiles(render([app({ media: { video: null, poster: null, image: "media/x-still.jpg" } })]));
  assert.match(still, /<img [^>]*src="media\/x-still\.jpg"[^>]*loading="lazy"/);
});

test("rail anchors and pause button", () => {
  const html = render(three());
  assert.match(html, /<a href="#app-a" data-i="0"[^>]*>A<\/a>/);
  assert.match(html, /<a href="#app-c" data-i="2"/);
  assert.match(html, /<button type="button" class="pause" aria-pressed="false"/);
});

test("tap band hidden by default, shown on request", () => {
  assert.doesNotMatch(render([app()]), /brew tap magia-practica\/tap/);
  assert.match(render([app()], { showTapBand: true }), /brew tap magia-practica\/tap/);
});

test("exactly one inline script, no external scripts", () => {
  const html = render([app()]);
  assert.equal(blocks(html, /<script\b/g).length, 1);
  assert.doesNotMatch(html, /<script[^>]*\bsrc=/);
});

test("escapes tag values", () => {
  const html = render([app({ price: "<b>x</b>", pricing: "paid", headline: `Say "hi" <now>`, name: "<script>x</script>" })]);
  assert.doesNotMatch(html, /<b>x<\/b>|<script>x/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.match(html, /Say &quot;hi&quot; &lt;now&gt;/);
});

test("year, brand and canonical; template has no host", () => {
  const html = render([app()]);
  assert.match(html, /© 2026 Magia Practica · Practical Magic/);
  assert.match(html, /Latin for practical magic/);
  assert.ok(html.includes(`<link rel="canonical" href="${SITE_BASE}/">`));
  assert.doesNotMatch(template, /magia-practica\.github\.io/);
});
