import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveApp, monogramHue } from "../scripts/resolve.mjs";
import { SITE_BASE } from "../scripts/config.mjs";
import { site } from "./helpers.mjs";

const miss = async () => ({ ok: false, status: 404 });
const repo = (name, extra = {}) => ({
  name, description: "", homepage: "", topics: [],
  html_url: `https://github.com/magia-practica/${name}`, ...extra,
});
const resolve = (r, html, release = null, fetch = miss) => resolveApp(r, html, release, { fetch });

test("name prefers application-name", async () => {
  const html = `<meta name="application-name" content="Vairë"><title>What is Vairë</title>`;
  assert.equal((await resolve(repo("vaire"), html)).name, "Vairë");
});

test("name takes og:title before colon", async () => {
  assert.equal((await resolve(repo("nag"), site("nag"))).name, "Nag");
});

test("name takes <title> before colon when og:title is missing", async () => {
  assert.equal((await resolve(repo("x"), "<title>Widget: does things</title>")).name, "Widget");
});

test("name falls back to repo", async () => {
  assert.equal((await resolve(repo("rollcall"), null)).name, "Rollcall");
  assert.equal((await resolve(repo("roll-call"), null)).name, "Roll Call");
});

test("pitch chain", async () => {
  assert.equal((await resolve(repo("rc", { description: "See devices" }), null)).pitch, "See devices");
  assert.match((await resolve(repo("vaire"), site("vaire"))).pitch, /^Vairë gathers meeting notes/);
  assert.equal((await resolve(repo("rc", { description: null }), null)).pitch, "");
});

test("relative og:image resolves", async () => {
  const app = await resolve(repo("rollcall"), `<meta property="og:image" content="img/list-light.jpg">`);
  assert.equal(app.image, "https://magia-practica.github.io/rollcall/img/list-light.jpg");
});

test("apple-touch-icon beats rel=icon, root-relative href resolves", async () => {
  const app = await resolve(repo("x"), `<link rel="icon" href="/fav.png"><link rel="apple-touch-icon" href="touch.png">`);
  assert.equal(app.image, `${SITE_BASE}/x/touch.png`);
  const only = await resolve(repo("x"), `<link href="/fav.png" rel="icon">`);
  assert.equal(only.image, `${SITE_BASE}/fav.png`);
});

test("icon.png probe", async () => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push([url, init?.method]);
    return { ok: url === `${SITE_BASE}/timber/icon.png` && init?.method === "HEAD" };
  };
  const app = await resolve(repo("timber"), "<title>Timber: no icons here</title>", null, fetch);
  assert.equal(app.image, `${SITE_BASE}/timber/icon.png`);
  assert.deepEqual(calls, [[`${SITE_BASE}/timber/icon.png`, "HEAD"]]);
});

test("probe that throws counts as a miss", async () => {
  const app = await resolve(repo("shade"), site("shade"), null, async () => { throw new Error("boom"); });
  assert.equal(app.image, null);
});

test("no image -> monogram", async () => {
  const app = await resolve(repo("shade"), site("shade"));
  assert.equal(app.image, null);
  assert.equal(app.monogram.letter, "S");
  assert.equal(app.monogram.hue, monogramHue("Shade"));
  assert.equal(monogramHue("Shade"), monogramHue("Shade"));
  assert.ok(Number.isInteger(monogramHue("Shade")) && monogramHue("Shade") >= 0 && monogramHue("Shade") < 360);
  assert.notEqual(monogramHue("Shade"), monogramHue("Timber"));
});

test("siteUrl", async () => {
  assert.equal((await resolve(repo("shade"), null)).siteUrl, `${SITE_BASE}/shade/`);
  assert.equal((await resolve(repo("nag", { homepage: "https://magia-practica.github.io/nag" }), null)).siteUrl, "https://magia-practica.github.io/nag/");
});

test("release fields", async () => {
  const rel = { tag_name: "v1.0.2", published_at: "2026-12-13T22:58:30Z", html_url: "https://github.com/magia-practica/nag/releases/tag/v1.0.2" };
  const app = await resolve(repo("nag"), null, rel);
  assert.equal(app.version, "v1.0.2");
  assert.equal(app.releasedAt, "2026-12-13T22:58:30Z");
  assert.equal(app.releasesUrl, "https://github.com/magia-practica/nag/releases");
  assert.equal(app.repoUrl, "https://github.com/magia-practica/nag");
  const none = await resolve(repo("nag"), null, null);
  assert.equal(none.version, null);
  assert.equal(none.releasedAt, null);
  assert.equal(none.releasesUrl, null);
});

test("platforms", async () => {
  const app = await resolve(repo("rc", { topics: ["linux", "rust", "macos"] }), null);
  assert.deepEqual(app.platforms, ["macos", "linux"]);
  assert.deepEqual((await resolve(repo("rc", { topics: undefined }), null)).platforms, []);
});

test("app icons beat og:image (og:image is often a large screenshot)", async () => {
  const app = await resolve(repo("rollcall"), site("rollcall"));
  assert.equal(app.image, `${SITE_BASE}/rollcall/img/icon.png`);
  const nag = await resolve(repo("nag"), site("nag"));
  assert.equal(nag.image, `${SITE_BASE}/nag/icon.png`);
});

test("final: unsafe or scheme-less homepage falls back or gets https", async () => {
  assert.equal((await resolve(repo("x", { homepage: "javascript:alert(1)//" }), null)).siteUrl, `${SITE_BASE}/x/`);
  assert.equal((await resolve(repo("x", { homepage: "example.com/app" }), null)).siteUrl, "https://example.com/app/");
  assert.equal((await resolve(repo("x", { homepage: "ftp://example.com" }), null)).siteUrl, `${SITE_BASE}/x/`);
});

test("final: non-http(s) image URLs are dropped", async () => {
  const app = await resolve(repo("x"), `<link rel="apple-touch-icon" href="javascript:alert(1)"><meta property="og:image" content="data:image/png;base64,AAAA">`);
  assert.equal(app.image, null);
  const next = await resolve(repo("x"), `<link rel="icon" href="javascript:x"><meta property="og:image" content="/ok.png">`);
  assert.equal(next.image, `${SITE_BASE}/ok.png`);
});

// ---- v2: pm: tags ----
import { parseAction, accentInk } from "../scripts/resolve.mjs";

const rel = { tag_name: "v1.0.0", published_at: "2026-12-13T00:00:00Z" };

test("v2 resolve: tagged app", async () => {
  const app = await resolve(repo("shade"), site("tagged"));
  assert.equal(app.price, "14-day trial · $5 once");
  assert.equal(app.pricing, "trial");
  assert.equal(app.headline, "Roll any window up into its title bar.");
  assert.deepEqual(app.actions, [
    { label: "Download free trial", url: "https://github.com/magia-practica/shade/releases/latest" },
    { label: "Buy for $5", url: "https://buy.polar.sh/x" },
  ]);
  assert.equal(app.brew, "brew install --cask magia-practica/tap/shade");
  assert.deepEqual(app.platforms, ["macos"]);
  assert.equal(app.accent, "#b9560f");
  assert.deepEqual(app.hero, { kind: "selector", selector: ".stage" });
});

test("v2 resolve: untagged app", async () => {
  const app = await resolve(repo("nag"), site("nag"));
  assert.equal(app.price, null);
  assert.equal(app.pricing, null);
  assert.equal(app.hero, null);
  assert.equal(app.brew, null);
  assert.equal(app.headline, "The reminder that won’t take the hint.");
  assert.deepEqual(app.actions, [{ label: "Visit site", url: `${SITE_BASE}/nag/` }]);
  const withRel = await resolve(repo("nag"), site("nag"), rel);
  assert.deepEqual(withRel.actions[1], { label: "Releases", url: "https://github.com/magia-practica/nag/releases" });
});

test("v2 resolve: headline falls back to pitch", async () => {
  const app = await resolve(repo("x", { description: "Does things" }), null);
  assert.equal(app.headline, "Does things");
});

const tagged = (tags) => tags.map(([k, v]) => `<meta name="pm:${k}" content="${v}">`).join("");

test("v2 resolve: pricing inference", async () => {
  assert.equal((await resolve(repo("x"), tagged([["price", "Free"]]))).pricing, "free");
  assert.equal((await resolve(repo("x"), tagged([["price", "free · open source"]]))).pricing, "free");
  assert.equal((await resolve(repo("x"), tagged([["price", "$5 once"]]))).pricing, "paid");
  assert.equal((await resolve(repo("x"), tagged([["price", "$5"], ["pricing", "bogus"]]))).pricing, "paid");
  assert.equal((await resolve(repo("x"), tagged([["price", "Free"], ["pricing", "open-source"]]))).pricing, "open-source");
  assert.equal((await resolve(repo("x"), tagged([["pricing", "free"]]))).pricing, null, "no price -> no badge, no pricing");
});

test("v2 parseAction", () => {
  const base = `${SITE_BASE}/x/`;
  assert.deepEqual(parseAction("Buy | https://x.test/a", base), { label: "Buy", url: "https://x.test/a" });
  assert.deepEqual(parseAction("A | B | /dl", base), { label: "A | B", url: `${SITE_BASE}/dl` });
  assert.deepEqual(parseAction("Get it | dl.zip", base), { label: "Get it", url: `${base}dl.zip` });
  assert.equal(parseAction("No pipe", base), null);
  assert.equal(parseAction("X | javascript:alert(1)", base), null);
  assert.equal(parseAction(" | https://x.test", base), null);
  assert.equal(parseAction(null, base), null);
});

test("v2 resolve: bad action falls back", async () => {
  const app = await resolve(repo("x"), tagged([["action", "Go | javascript:alert(1)"], ["action-2", "nope"]]));
  assert.deepEqual(app.actions, [{ label: "Visit site", url: `${SITE_BASE}/x/` }]);
});

test("v2 resolve: hero kinds", async () => {
  const hero = async (v) => (await resolve(repo("rollcall"), tagged([["hero", v]]))).hero;
  assert.deepEqual(await hero("img/list-light.jpg"), { kind: "url", url: `${SITE_BASE}/rollcall/img/list-light.jpg` });
  assert.deepEqual(await hero("hero.MP4"), { kind: "url", url: `${SITE_BASE}/rollcall/hero.MP4` });
  assert.deepEqual(await hero(".stage"), { kind: "selector", selector: ".stage" });
  assert.deepEqual(await hero("#hero &gt; figure"), { kind: "selector", selector: "#hero > figure" });
  assert.equal(await hero("javascript:x/y"), null);
});

test("v2 resolve: accent", async () => {
  const accent = async (v) => (await resolve(repo("x"), tagged([["accent", v]]))).accent;
  assert.equal(await accent("#B9560F"), "#B9560F");
  assert.match(await accent("red"), /^#[0-9a-f]{6}$/);
  assert.match(await accent("#fff"), /^#[0-9a-f]{6}$/);
  const app = await resolve(repo("x"), tagged([["accent", "#f5f0e0"]]));
  assert.equal(app.accentInk, "#1f1a2e");
});

test("v2 accentInk", () => {
  assert.equal(accentInk("#f5f0e0"), "#1f1a2e");
  assert.equal(accentInk("#5b3fa8"), "#ffffff");
  // Mid-tone accents: whichever ink has the higher contrast wins (white on #e0590f is only 3.75:1).
  assert.equal(accentInk("#e0590f"), "#1f1a2e");
  assert.equal(accentInk("#f59e0b"), "#1f1a2e");
  assert.equal(accentInk("#2f6b3c"), "#ffffff");
  assert.equal(accentInk("#1f2fd6"), "#ffffff");
});

test("v2 fallback accent: ink gives at least 4.5:1 for every hue", async () => {
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const name of ["Nag", "Timber", "Shade", "Vaire", "Roll Call", "Zed", "Quill", "Aster"]) {
    const app = await resolve(repo(name.toLowerCase().replace(" ", "")), `<title>${name}</title>`);
    assert.match(app.accent, /^#[0-9a-f]{6}$/, name);
    assert.ok(ratio(app.accent, app.accentInk) >= 4.5, `${name}: ${app.accent} on ${app.accentInk} = ${ratio(app.accent, app.accentInk).toFixed(2)}`);
  }
});

test("v2 platforms prefer pm:platforms, in canonical order, filtered", async () => {
  const app = await resolve(repo("x", { topics: ["linux"] }), tagged([["platforms", "linux bsd macos"]]));
  assert.deepEqual(app.platforms, ["macos", "linux"]);
});
