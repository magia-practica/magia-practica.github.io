import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderPage, escapeHtml } from "../scripts/render.mjs";
import { SITE_BASE } from "../scripts/config.mjs";

const template = readFileSync(new URL("../site/template.html", import.meta.url), "utf8");
const now = new Date("2026-12-13T12:00:00Z");
const app = (over = {}) => ({
  repo: "nag", name: "Nag", pitch: "Stays on screen.", image: "https://magia-practica.github.io/nag/icon.png",
  monogram: { letter: "N", hue: 42 }, siteUrl: "https://magia-practica.github.io/nag/",
  repoUrl: "https://github.com/magia-practica/nag", releasesUrl: "https://github.com/magia-practica/nag/releases",
  version: "v1.0.2", releasedAt: "2026-12-13T22:58:30Z", platforms: [], ...over,
});
const render = (apps) => renderPage(apps, template, { now });
const cards = (html) => [...html.matchAll(/<article class="app"[\s\S]*?<\/article>/g)].map((m) => m[0]);

test("escapeHtml escapes the five characters", () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`), "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
});

test("renders one card per app, in order", () => {
  const out = cards(render([app({ name: "One" }), app({ name: "Two" })]));
  assert.equal(out.length, 2);
  assert.match(out[0], />One</);
  assert.match(out[1], />Two</);
});

test("no markers left behind", () => {
  assert.doesNotMatch(render([app()]), /<!--(APPS|YEAR|BASE)-->/);
});

test("escapes text", () => {
  const html = render([app({ name: "<script>x</script>", pitch: 'A & "B"' })]);
  assert.doesNotMatch(html, /<script>x/);
  assert.match(html, /A &amp; &quot;B&quot;/);
});

test("image card", () => {
  const [c] = cards(render([app()]));
  assert.match(c, /<img [^>]*src="https:\/\/magia-practica\.github\.io\/nag\/icon\.png"/);
  assert.match(c, /<img [^>]*alt=""/);
  assert.match(c, /<img [^>]*width="\d+"/);
  assert.match(c, /<img [^>]*height="\d+"/);
  assert.match(c, /<img [^>]*loading="lazy"/);
  assert.doesNotMatch(c, /class="monogram"/);
});

test("monogram card", () => {
  const [c] = cards(render([app({ image: null, name: "Shade", monogram: { letter: "S", hue: 217 } })]));
  assert.doesNotMatch(c, /<img/);
  assert.match(c, /class="monogram"[^>]*style="--h:217"[^>]*>S</);
});

test("version line", () => {
  const [c] = cards(render([app()]));
  assert.match(c, /class="version"/);
  assert.match(c, /v1\.0\.2/);
  assert.match(c, /Dec 13, 2026/);
  const [none] = cards(render([app({ version: null, releasedAt: null, releasesUrl: null })]));
  assert.doesNotMatch(none, /class="version"/);
});

test("links", () => {
  const [c] = cards(render([app()]));
  assert.match(c, /href="https:\/\/magia-practica\.github\.io\/nag\/"/);
  assert.match(c, /href="https:\/\/github\.com\/magia-practica\/nag\/releases"/);
  const [noRel] = cards(render([app({ releasesUrl: null })]));
  assert.match(noRel, /href="https:\/\/github\.com\/magia-practica\/nag"/);
});

test("platforms", () => {
  assert.doesNotMatch(cards(render([app()]))[0], /class="platforms"/);
  assert.match(cards(render([app({ platforms: ["macos", "linux"] })]))[0], /class="platforms"[^>]*>macOS · Linux</);
});

test("year, brand and canonical", () => {
  const html = render([app()]);
  assert.match(html, /© 2026 Magia Practica · Practical Magic/);
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)[1].replace(/<[^>]+>/g, "");
  assert.equal(h1, "Practical Magic.");
  assert.match(html, /Latin for practical magic/);
  assert.ok(html.includes(`<link rel="canonical" href="${SITE_BASE}/">`));
  assert.doesNotMatch(template, /magia-practica\.github\.io/, "template must not hardcode the host");
  assert.doesNotMatch(html, /<script/i, "no JavaScript");
});
