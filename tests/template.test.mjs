// Behaviour of the template's inline script in real Chromium. Media playback is stubbed: each
// <video> records play()/pause() in data-state, so no codec or network is needed.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { renderPage } from "../scripts/render.mjs";
import { PAUSE_CSS } from "../scripts/snapshot.mjs";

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

// ---- live heroes: sandboxed same-origin frames, loaded and paused by the slideshow ----
const liveApp = (repo) => ({ ...app(repo), media: {
  video: null, poster: `media/${repo}.jpg`, image: `media/${repo}.jpg`,
  html: `media/${repo}-hero.html`, box: { x: 600, y: 100, width: 400, height: 300 },
} });
const liveHtml = renderPage([liveApp("a"), liveApp("b")], template, { now: new Date("2026-12-13T12:00:00Z") });
const HERO = `<!DOCTYPE html><html><head><style>${PAUSE_CSS}body{margin:0}
.stage{position:absolute;left:600px;top:100px;width:400px;height:300px;margin:0;animation:c 2s linear infinite}
@keyframes c{from{opacity:1}to{opacity:.2}}</style></head><body><figure class="stage"></figure></body></html>`;

describe("live heroes", () => {
  let browser;
  before(async () => { if (chromium) browser = await chromium.launch(); });
  after(async () => { await browser?.close(); });

  const open = async (opts = {}) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...opts });
    const heroLoads = [];
    await page.route("**/*", (r) => {
      const url = r.request().url();
      if (url === "https://hub.test/") return r.fulfill({ contentType: "text/html", body: liveHtml });
      if (/\/media\/[ab]-hero\.html$/.test(url)) { heroLoads.push(url); return r.fulfill({ contentType: "text/html", body: HERO }); }
      return r.abort();
    });
    await page.goto("https://hub.test/", { waitUntil: "domcontentloaded" });
    return { page, heroLoads };
  };
  const frames = (page) => page.$$eval("[data-slide] iframe", (fs) => fs.map((f) => {
    const st = f.contentDocument?.querySelector(".stage");
    return {
      src: f.getAttribute("src"),
      paused: st ? f.contentDocument.documentElement.classList.contains("pm-paused") : null,
      play: st ? getComputedStyle(st).animationPlayState : null,
    };
  }));
  const settle = (page) => page.waitForFunction(() => {
    const f = document.querySelector("[data-slide].on iframe");
    return Boolean(f?.getAttribute("src") && f.contentDocument?.readyState === "complete" && f.contentDocument.querySelector(".stage"));
  });
  // Below the cinema (it spans the top of the page), so hover doesn't hold the slideshow paused.
  const away = (page) => page.mouse.move(1, page.viewportSize().height - 1);

  test("current live frame loads; others don't", { skip, timeout: 30_000 }, async () => {
    const { page } = await open();
    await away(page);
    await settle(page);
    const [a, b] = await frames(page);
    assert.equal(a.src, "media/a-hero.html");
    assert.equal(b.src, null);
    assert.equal(a.paused, false);
    assert.equal(a.play, "running");
    await page.close();
  });

  test("showing a slide loads it and pauses the other", { skip, timeout: 30_000 }, async () => {
    const { page } = await open();
    await settle(page);
    await page.click(".rail a[data-i='1']");
    await away(page);
    await settle(page);
    const [a, b] = await frames(page);
    assert.equal(b.src, "media/b-hero.html");
    assert.equal(b.paused, false);
    assert.equal(a.paused, true);
    assert.equal(a.play, "paused");
    await page.close();
  });

  test("pause button pauses the current frame", { skip, timeout: 30_000 }, async () => {
    const { page } = await open();
    await settle(page);
    await page.click(".pause");
    await away(page);
    let [a] = await frames(page);
    assert.equal(a.paused, true);
    assert.equal(a.play, "paused");
    await page.click(".pause");
    await away(page);
    [a] = await frames(page);
    assert.equal(a.paused, false);
    await page.close();
  });

  test("hovering the cinema pauses the current frame", { skip, timeout: 30_000 }, async () => {
    const { page } = await open();
    await away(page);
    await settle(page);
    await page.hover("[data-slide].on .stage");
    assert.equal((await frames(page))[0].paused, true);
    await away(page);
    assert.equal((await frames(page))[0].paused, false);
    await page.close();
  });

  test("a frame shows only once loaded, already in the right pause state", { skip, timeout: 30_000 }, async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    let release;
    const gate = new Promise((r) => (release = r));
    await page.route("**/*", async (r) => {
      const url = r.request().url();
      if (url === "https://hub.test/") return r.fulfill({ contentType: "text/html", body: liveHtml });
      if (/\/media\/a-hero\.html$/.test(url)) { await gate; return r.fulfill({ contentType: "text/html", body: HERO }); }
      return r.abort();
    });
    await page.goto("https://hub.test/", { waitUntil: "domcontentloaded" });
    await away(page);
    const shown = () => page.$eval("[data-slide].on iframe", (f) => getComputedStyle(f).display);
    assert.equal(await shown(), "none", "hidden while loading: the poster shows");
    await page.click(".pause"); // paused before the frame has loaded
    await away(page);
    release();
    await settle(page);
    await page.waitForFunction(() => document.querySelector("[data-slide].on iframe").hasAttribute("data-ready"));
    assert.equal(await shown(), "block");
    assert.equal((await frames(page))[0].paused, true, "a late load still gets the pause");
    await page.close();
  });

  test("reduced motion never loads frames", { skip, timeout: 30_000 }, async () => {
    const { page, heroLoads } = await open({ reducedMotion: "reduce" });
    await page.waitForTimeout(500);
    assert.deepEqual((await frames(page)).map((f) => f.src), [null, null]);
    assert.deepEqual(heroLoads, []);
    assert.equal(await page.$eval("[data-slide].on .live img", (i) => getComputedStyle(i).display), "block");
    await page.close();
  });

  test("scaled to fit the stage, hero aspect kept", { skip, timeout: 30_000 }, async () => {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const { page } = await open({ viewport });
      await settle(page);
      const { live, stage } = await page.evaluate(() => ({
        live: document.querySelector("[data-slide].on .live").getBoundingClientRect().toJSON(),
        stage: document.querySelector("[data-slide].on .stage").getBoundingClientRect().toJSON(),
      }));
      assert.ok(live.width <= stage.width + 0.5 && live.height <= stage.height + 0.5, `${viewport.width}: fits`);
      assert.ok(Math.abs(live.width / live.height - 400 / 300) < 0.0134, `${viewport.width}: aspect ${live.width / live.height}`);
      assert.ok(live.width >= stage.width - 0.5 || live.height >= stage.height - 0.5, `${viewport.width}: fills one side`);
      await page.close();
    }
  });

  test("no JS shows the poster and loads no frame", { skip, timeout: 30_000 }, async () => {
    const { page, heroLoads } = await open({ javaScriptEnabled: false });
    await page.waitForTimeout(300);
    assert.deepEqual(heroLoads, []);
    assert.equal(await page.$eval("[data-slide] iframe", (f) => getComputedStyle(f).display), "none");
    assert.equal(await page.$eval("[data-slide] .live img", (i) => getComputedStyle(i).display), "block");
    await page.close();
  });
});
