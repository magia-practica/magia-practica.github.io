// The in-page hero snapshot, in real Chromium against a local fixture page.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { snapshotPage, PAUSE_CSS } from "../scripts/snapshot.mjs";

let chromium = null;
try { ({ chromium } = await import("playwright")); if (!existsSync(chromium.executablePath())) chromium = null; } catch {}
const skip = chromium ? false : "needs chromium (npx playwright install chromium)";
const fixtures = fileURLToPath(new URL("./fixtures/capture/", import.meta.url));
const VIEW = { width: 1280, height: 800 };

describe("snapshotPage", { skip }, () => {
  let server, base, browser, snap, page;
  before(async () => {
    server = createServer(async (req, res) => {
      try {
        const body = await readFile(join(fixtures, req.url.replace(/^\/+|\/$/g, "") + ".html"));
        res.writeHead(200, { "content-type": "text/html" }).end(body);
      } catch { res.writeHead(404).end("nope"); }
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch();
    const src = await browser.newPage({ viewport: VIEW });
    await src.goto(`${base}/hero`);
    snap = await src.evaluate(snapshotPage, { selector: ".stage", siteUrl: `${base}/hero/`, pauseCss: PAUSE_CSS });
    page = await browser.newPage({ viewport: VIEW });
    await page.setContent(snap.html);
  });
  after(async () => { await browser?.close(); server?.close(); });

  const style = (sel, prop) => page.$eval(sel, (el, p) => getComputedStyle(el)[p], prop);

  test("snapshot keeps the hero at the same box", async () => {
    assert.deepEqual(snap.box, { x: 600, y: 100, width: 400, height: 300 });
    const r = await page.$eval(".stage", (el) => el.getBoundingClientRect().toJSON());
    for (const k of ["x", "y", "width", "height"]) assert.ok(Math.abs(r[k] - snap.box[k]) <= 0.5, `${k}: ${r[k]}`);
  });

  test("snapshot hides everything else", async () => {
    for (const sel of ["h1", "p.a", "button", "a", "img"]) assert.equal(await style(sel, "visibility"), "hidden", sel);
    assert.equal(await style(".stage", "visibility"), "visible");
    assert.equal(await style(".stage span", "visibility"), "visible");
  });

  test("sibling and media-query styles survive", async () => {
    assert.equal(await style(".stage", "outlineColor"), "rgb(10, 20, 30)");
    assert.notEqual(await style(".stage", "backgroundColor"), "rgb(255, 0, 255)");
  });

  test("no script survives", async () => {
    assert.doesNotMatch(snap.html, /<script/i);
    assert.doesNotMatch(snap.html, /\son[a-z]+=/i);
    assert.doesNotMatch(snap.html, /javascript:/i);
    assert.equal(await page.evaluate(() => window.ran), undefined);
  });

  test("no SVG script, nested frame or disguised javascript: URL survives", async () => {
    assert.doesNotMatch(snap.html, /<script/i, "SVG <script> (lower-case tagName) must go");
    assert.doesNotMatch(snap.html, /<(iframe|frame|object|embed)\b/i);
    assert.doesNotMatch(snap.html, /srcdoc/i);
    const hrefs = await page.$$eval("[href]", (els) => els.map((e) => e.getAttribute("href")));
    for (const h of hrefs) assert.doesNotMatch(h.replace(/[\u0000- ]/g, ""), /^javascript:/i, `href ${JSON.stringify(h)}`);
    assert.equal(await page.evaluate(() => window.svgran), undefined);
  });

  test("a CSP blocks scripts, objects, frames and forms even when the copy is opened directly", async () => {
    const csp = await page.$eval('meta[http-equiv="Content-Security-Policy"]', (m) => m.content);
    for (const d of ["script-src 'none'", "object-src 'none'", "frame-src 'none'", "form-action 'none'"]) assert.ok(csp.includes(d), d);
    assert.ok(snap.html.indexOf("Content-Security-Policy") < snap.html.indexOf("<style"), "CSP comes before any content");
  });

  test("hidden media is not fetched", async () => {
    const img = await page.$eval("img", (el) => ({ src: el.getAttribute("src"), w: el.getAttribute("width"), h: el.getAttribute("height") }));
    assert.deepEqual(img, { src: null, w: "50", h: "50" });
  });

  test("head is set up", async () => {
    assert.equal(await page.$eval("base", (el) => el.getAttribute("href")), `${base}/hero/`);
    assert.equal(await page.$eval('meta[name="color-scheme"]', (el) => el.content), "light");
    assert.ok(await page.$$eval("style", (els) => els.some((s) => s.textContent.includes("html.pm-paused"))));
  });

  test("pause works", async () => {
    assert.equal(await style(".stage", "animationPlayState"), "running");
    await page.evaluate(() => document.documentElement.classList.add("pm-paused"));
    assert.equal(await style(".stage", "animationPlayState"), "paused");
    await page.evaluate(() => document.documentElement.classList.remove("pm-paused"));
  });

  test("missing element", async () => {
    const src = await browser.newPage({ viewport: VIEW });
    await src.goto(`${base}/hero`);
    assert.deepEqual(await src.evaluate(snapshotPage, { selector: ".nope", siteUrl: base, pauseCss: PAUSE_CSS }), { error: "not found" });
    assert.match((await src.evaluate(snapshotPage, { selector: "[[bad", siteUrl: base, pauseCss: PAUSE_CSS })).error, /selector/i);
  });
});
