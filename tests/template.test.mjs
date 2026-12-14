// Behaviour of the template's inline script in real Chromium. Media playback is stubbed: each
// <video> records play()/pause() in data-state, so no codec or network is needed.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { renderPage } from "../scripts/render.mjs";

let chromium = null;
try { ({ chromium } = await import("playwright")); if (!existsSync(chromium.executablePath())) chromium = null; } catch {}
const skip = chromium ? false : "needs chromium (npx playwright install chromium)";

const template = readFileSync(new URL("../site/template.html", import.meta.url), "utf8");
const app = (repo) => ({
  repo, name: repo.toUpperCase(), pitch: "p", headline: "h", image: null, monogram: { letter: "X", hue: 42 },
  siteUrl: `https://example.test/${repo}/`, repoUrl: `https://github.com/x/${repo}`, releasesUrl: null,
  version: null, releasedAt: null, platforms: [], price: null, pricing: null,
  actions: [{ label: "Visit site", url: `https://example.test/${repo}/` }], brew: null,
  accent: "#2f6b3c", accentInk: "#ffffff", hero: null,
  media: { video: `https://example.test/${repo}.mp4`, poster: null, image: null },
});
const html = renderPage([app("a"), app("b")], template, { now: new Date("2026-12-13T12:00:00Z") });

const STUB = () => {
  HTMLMediaElement.prototype.play = function () { this.dataset.state = "playing"; return Promise.resolve(); };
  HTMLMediaElement.prototype.pause = function () { this.dataset.state = "paused"; };
};

describe("template script", () => {
  let browser;
  before(async () => { if (chromium) browser = await chromium.launch(); });
  after(async () => { await browser?.close(); });

  const open = async (opts = {}) => {
    const page = await browser.newPage(opts);
    await page.route("**/*", (r) => (r.request().url() === "https://hub.test/"
      ? r.fulfill({ contentType: "text/html", body: html }) : r.abort()));
    await page.addInitScript(STUB);
    await page.goto("https://hub.test/", { waitUntil: "domcontentloaded" });
    return page;
  };
  const states = (page) => page.$$eval("[data-slide] video", (vs) => vs.map((v) => v.dataset.state ?? "idle"));

  test("the pause button stops the current video, and nothing plays while paused", { skip, timeout: 30_000 }, async () => {
    const page = await open();
    assert.deepEqual(await states(page), ["playing", "paused"]);
    await page.click(".pause");
    assert.equal((await states(page))[0], "paused", "pause must stop the looping video");
    await page.click(".rail a[data-i='1']");
    assert.notEqual((await states(page))[1], "playing", "switching slides while paused must not start a video");
    await page.click(".pause");
    assert.equal((await states(page))[1], "playing", "resume plays the current video");
    await page.close();
  });

  test("reduced motion: no video plays", { skip, timeout: 30_000 }, async () => {
    const page = await open({ reducedMotion: "reduce" });
    assert.ok(!(await states(page)).includes("playing"));
    await page.close();
  });
});
