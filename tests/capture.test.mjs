import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdtemp, stat } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { captureAll, cropBox } from "../scripts/capture.mjs";

const VIEW = { width: 1280, height: 800 };

test("cropBox scales and evens", () => {
  assert.deepEqual(cropBox({ x: 655, y: 88, width: 545, height: 544 }, VIEW, 2), { x: 1310, y: 176, w: 1090, h: 1088 });
});
test("cropBox clips to the viewport", () => {
  assert.deepEqual(cropBox({ x: 100, y: 600, width: 500, height: 2000 }, VIEW, 2), { x: 200, y: 1200, w: 1000, h: 400 });
  assert.deepEqual(cropBox({ x: -50, y: 10, width: 100, height: 100 }, VIEW, 2), { x: 0, y: 20, w: 100, h: 200 });
});
test("cropBox rejects tiny or empty boxes", () => {
  assert.equal(cropBox({ x: 0, y: 0, width: 0, height: 100 }, VIEW, 2), null);
  assert.equal(cropBox({ x: 1270, y: 0, width: 400, height: 100 }, VIEW, 2), null, "only 10px visible");
  assert.equal(cropBox({ x: 0, y: 900, width: 100, height: 100 }, VIEW, 2), null, "below the fold");
});

// ---- integration: real Chromium + ffmpeg against local fixture pages ----
const fixtures = fileURLToPath(new URL("./fixtures/capture/", import.meta.url));
const have = (bin) => { try { execFileSync(bin, ["-version"], { stdio: "ignore" }); return true; } catch { return false; } };
let chromiumOk = false;
try { const { chromium } = await import("playwright"); chromiumOk = existsSync(chromium.executablePath()); } catch {}
const missing = [!have("ffmpeg") && "ffmpeg", !have("ffprobe") && "ffprobe", !chromiumOk && "chromium (npx playwright install chromium)"].filter(Boolean);
const skip = missing.length ? `needs ${missing.join(", ")}` : false;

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

/** Average colour of one frame, as [r, g, b]. */
const avgColor = (file, t) => [...execFileSync("ffmpeg", ["-v", "error", "-ss", t, "-i", file, "-frames:v", "1",
  "-vf", "scale=1:1:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])];

const probe = (file) => JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0",
  "-show_entries", "stream=codec_name,width,height:format=duration", "-of", "json", file]).toString());

it("records a selector to mp4 + jpeg poster", { skip, timeout: 60_000 }, async () => {
  const outDir = await mkdtemp(join(tmpdir(), "cap-"));
  const m = await captureAll([{ repo: "anim", siteUrl: `${base}/anim`, selector: ".stage" }], { outDir });
  assert.deepEqual(m.anim, { video: "media/anim.mp4", poster: "media/anim.jpg", still: "media/anim-still.jpg" });
  const info = probe(join(outDir, "media/anim.mp4"));
  assert.equal(info.streams[0].codec_name, "h264");
  assert.equal(info.streams[0].width, 400, "native crop width (400 css px), capped at 960");
  assert.equal(info.streams[0].height, 300);
  const d = Number(info.format.duration);
  assert.ok(d >= 5.5 && d <= 6.5, `duration ${d}`);
  assert.ok((await stat(join(outDir, "media/anim.jpg"))).size > 0);
  // The frames must show the animated element (orange→green), not the empty part of the video.
  for (const t of ["0.5", "3", "5.5"]) {
    const [r, g, b] = avgColor(join(outDir, "media/anim.mp4"), t);
    assert.ok(!(Math.abs(r - g) < 12 && Math.abs(g - b) < 12), `frame at ${t}s is grey (${r},${g},${b})`);
  }
  const manifest = JSON.parse(await readFile(join(outDir, "media/manifest.json"), "utf8"));
  assert.deepEqual(manifest, m);
});

it("missing selector -> still + error", { skip, timeout: 60_000 }, async () => {
  const outDir = await mkdtemp(join(tmpdir(), "cap-"));
  const m = await captureAll([{ repo: "static", siteUrl: `${base}/static`, selector: ".stage" }], { outDir, recordMs: 1000 });
  assert.equal(m.static.still, "media/static-still.jpg");
  assert.match(m.static.error, /no element/);
  assert.equal(m.static.video, undefined);
  assert.ok((await stat(join(outDir, "media/static-still.jpg"))).size > 0);
});

it("a failure after the still keeps the still (invalid selector)", { skip, timeout: 60_000 }, async () => {
  const outDir = await mkdtemp(join(tmpdir(), "cap-"));
  const m = await captureAll([{ repo: "static", siteUrl: `${base}/static`, selector: "[[bad" }], { outDir, recordMs: 1000 });
  assert.equal(m.static.still, "media/static-still.jpg");
  assert.ok(m.static.error);
  assert.equal(m.static.video, undefined);
});

it("no selector -> still only", { skip, timeout: 60_000 }, async () => {
  const outDir = await mkdtemp(join(tmpdir(), "cap-"));
  const m = await captureAll([{ repo: "static", siteUrl: `${base}/static`, selector: null }], { outDir });
  assert.deepEqual(m.static, { still: "media/static-still.jpg" });
});

it("tall element is clipped to the viewport", { skip, timeout: 60_000 }, async () => {
  const outDir = await mkdtemp(join(tmpdir(), "cap-"));
  const m = await captureAll([{ repo: "tall", siteUrl: `${base}/tall`, selector: ".stage" }], { outDir, recordMs: 2000 });
  assert.equal(m.tall.video, "media/tall.mp4");
  const info = probe(join(outDir, "media/tall.mp4"));
  assert.equal(info.streams[0].width, 500);
  assert.equal(info.streams[0].height, 200, "clipped at the bottom of the 800px viewport");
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
