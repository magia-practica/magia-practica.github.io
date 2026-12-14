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
  const app = await resolve(repo("timber"), site("timber"), null, fetch);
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
