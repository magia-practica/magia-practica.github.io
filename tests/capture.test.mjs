import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdtemp, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { captureAll, clipBox } from "../scripts/capture.mjs";

const VIEW = { width: 1280, height: 800 };

test("clipBox keeps fractional CSS pixels (no rounding)", () => {
  assert.deepEqual(clipBox({ x: 668.5, y: 101.75, width: 531.25, height: 425.5 }, VIEW), { x: 668.5, y: 101.75, width: 531.25, height: 425.5 });
});
test("clipBox clips to the viewport", () => {
  assert.deepEqual(clipBox({ x: 100, y: 600, width: 500, height: 2000 }, VIEW), { x: 100, y: 600, width: 500, height: 200 });
  assert.deepEqual(clipBox({ x: -50, y: 10, width: 100, height: 100 }, VIEW), { x: 0, y: 10, width: 50, height: 100 });
});
test("clipBox rejects tiny or empty boxes", () => {
  assert.equal(clipBox({ x: 0, y: 0, width: 0, height: 100 }, VIEW), null);
  assert.equal(clipBox({ x: 1270, y: 0, width: 400, height: 100 }, VIEW), null, "only 10px visible");
  assert.equal(clipBox({ x: 0, y: 900, width: 100, height: 100 }, VIEW), null, "below the fold");
});

// ---- integration: real Chromium against local fixture pages ----
const fixtures = fileURLToPath(new URL("./fixtures/capture/", import.meta.url));
let chromiumOk = false;
try { const { chromium } = await import("playwright"); chromiumOk = existsSync(chromium.executablePath()); } catch {}
const skip = chromiumOk ? false : "needs chromium (npx playwright install chromium)";

describe("capture against local fixture pages", () => {
const it = test;
let server, base;
before(async () => {
  server = createServer(async (req, res) => {
    if (req.url.startsWith("/hang")) return; // never respond
    try {
      const body = await readFile(join(fixtures, req.url.replace(/^\/+|\/$/g, "") + ".html"));
      res.writeHead(200, { "content-type": "text/html" }).end(body);
    } catch { res.writeHead(404).end("nope"); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

it("snapshots a selector to html + jpeg poster", { skip, timeout: 60_000 }, async () => {
  const outDir = await mkdtemp(join(tmpdir(), "cap-"));
  const m = await captureAll([{ repo: "anim", siteUrl: `${base}/anim`, selector: ".stage" }], { outDir });
  assert.deepEqual(m.anim, {
    html: "media/anim-hero.html", box: { x: 640, y: 116, width: 400, height: 300 }, // figure keeps its default 16px 40px margin
    poster: "media/anim.jpg", still: "media/anim-still.jpg",
  });
  const html = await readFile(join(outDir, "media/anim-hero.html"), "utf8");
  assert.match(html, /class="stage"/);
  assert.doesNotMatch(html, /<script/i);
  assert.ok((await stat(join(outDir, "media/anim.jpg"))).size > 0);
  const manifest = JSON.parse(await readFile(join(outDir, "media/manifest.json"), "utf8"));
  assert.deepEqual(manifest, m);
});

it("missing selector -> still + error", { skip, timeout: 60_000 }, async () => {
  const outDir = await mkdtemp(join(tmpdir(), "cap-"));
  const m = await captureAll([{ repo: "static", siteUrl: `${base}/static`, selector: ".stage" }], { outDir });
  assert.equal(m.static.still, "media/static-still.jpg");
  assert.match(m.static.error, /no element/);
  assert.equal(m.static.html, undefined);
  assert.ok((await stat(join(outDir, "media/static-still.jpg"))).size > 0);
});

it("a failure after the still keeps the still (invalid selector)", { skip, timeout: 60_000 }, async () => {
  const outDir = await mkdtemp(join(tmpdir(), "cap-"));
  const m = await captureAll([{ repo: "static", siteUrl: `${base}/static`, selector: "[[bad" }], { outDir });
  assert.equal(m.static.still, "media/static-still.jpg");
  assert.ok(m.static.error);
  assert.equal(m.static.html, undefined);
});

it("no selector -> still only", { skip, timeout: 60_000 }, async () => {
  const outDir = await mkdtemp(join(tmpdir(), "cap-"));
  const m = await captureAll([{ repo: "static", siteUrl: `${base}/static`, selector: null }], { outDir });
  assert.deepEqual(m.static, { still: "media/static-still.jpg" });
});

it("the box is the hero's exact CSS box, not rounded", { skip, timeout: 60_000 }, async () => {
  const outDir = await mkdtemp(join(tmpdir(), "cap-"));
  const m = await captureAll([{ repo: "frac", siteUrl: `${base}/frac`, selector: ".stage" }], { outDir });
  assert.deepEqual(m.frac.box, { x: 668.5, y: 101.75, width: 531.25, height: 425.5 });
  assert.ok((await stat(join(outDir, "media/frac.jpg"))).size > 0, "poster clip accepts fractions");
});

it("tall element is clipped to the viewport", { skip, timeout: 60_000 }, async () => {
  const outDir = await mkdtemp(join(tmpdir(), "cap-"));
  const m = await captureAll([{ repo: "tall", siteUrl: `${base}/tall`, selector: ".stage" }], { outDir });
  assert.equal(m.tall.html, "media/tall-hero.html");
  assert.deepEqual(m.tall.box, { x: 100, y: 600, width: 500, height: 200 }, "clipped at the bottom of the 800px viewport");
});

it("a hanging site times out; others still captured", { skip, timeout: 60_000 }, async () => {
  const outDir = await mkdtemp(join(tmpdir(), "cap-"));
  const m = await captureAll([
    { repo: "hang", siteUrl: `${base}/hang`, selector: ".stage" },
    { repo: "static", siteUrl: `${base}/static`, selector: null },
  ], { outDir, siteTimeoutMs: 3000 });
  assert.match(m.hang.error, /timeout/);
  assert.equal(m.static.still, "media/static-still.jpg");
});

it("browser launch failure -> every entry errors, no throw", async () => {
  const outDir = await mkdtemp(join(tmpdir(), "cap-"));
  const m = await captureAll([{ repo: "a", siteUrl: "https://x.test/", selector: null }], {
    outDir, launch: async () => { throw new Error("no chromium"); },
  });
  assert.match(m.a.error, /^browser unavailable: no chromium/);
});

});
