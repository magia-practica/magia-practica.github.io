// Records each app's hero for the cinema stage.
//
// For every plan: open the site at 1280×800 (device scale 2), take a still of the viewport,
// then, if there is a selector, record `recordMs` of that element and cut it out of the page
// video with ffmpeg as a small H.264 loop plus a JPEG poster. Nothing here throws: a failure
// becomes {error} in the manifest and the page falls back down the media chain.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = promisify(execFile);
const VIEWPORT = { width: 1280, height: 800 };
const SCALE = 2; // stills and posters are sharp (deviceScaleFactor 2)…
// …but Playwright's video ignores deviceScaleFactor: frames are always CSS pixels. Recording at
// a larger size only pads the frame with grey, so the video is recorded and cropped at 1x.
const VIDEO_SCALE = 1;
const OUT_WIDTH = 960;

const even = (n) => Math.floor(n / 2) * 2;

/**
 * Clips a CSS-pixel box to the viewport and converts it to video pixels.
 * @returns {{x:number,y:number,w:number,h:number}|null} null when less than 16px is visible.
 */
export function cropBox(box, viewport, scale) {
  const x0 = Math.max(0, box.x);
  const y0 = Math.max(0, box.y);
  const x1 = Math.min(viewport.width, box.x + box.width);
  const y1 = Math.min(viewport.height, box.y + box.height);
  if (x1 - x0 < 16 || y1 - y0 < 16) return null;
  return { x: even(x0 * scale), y: even(y0 * scale), w: even((x1 - x0) * scale), h: even((y1 - y0) * scale) };
}

const ffmpeg = (args) => run("ffmpeg", ["-y", "-v", "error", ...args], { maxBuffer: 1 << 24 });

async function defaultLaunch() {
  const { chromium } = await import("playwright");
  return chromium.launch();
}

/** Fills `entry` as it goes, so a later failure still leaves the still that was already saved. */
async function captureOne(browser, plan, entry, { outDir, recordMs, settleMs, tmp }) {
  const media = join(outDir, "media");
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: SCALE,
    colorScheme: "light",
    reducedMotion: "no-preference",
    ...(plan.selector ? { recordVideo: { dir: tmp, size: VIEWPORT } } : {}),
  });
  try {
    const t0 = Date.now();
    const page = await context.newPage();
    await page.goto(plan.siteUrl, { waitUntil: "load" });
    await page.waitForTimeout(settleMs);
    const tStart = Date.now();

    await page.screenshot({ path: join(media, `${plan.repo}-still.jpg`), type: "jpeg", quality: 80 });
    entry.still = `media/${plan.repo}-still.jpg`;
    if (!plan.selector) return entry;

    const handle = await page.$(plan.selector);
    const box = handle && (await handle.boundingBox());
    const crop = box && cropBox(box, VIEWPORT, VIDEO_SCALE);
    if (!crop) {
      entry.error = `no element: ${plan.selector} ${handle ? "has no visible area" : "not found"}`;
      return entry;
    }
    await page.screenshot({ path: join(media, `${plan.repo}.jpg`), type: "jpeg", quality: 80, clip: { x: crop.x, y: crop.y, width: crop.w, height: crop.h } });
    await page.waitForTimeout(recordMs);
    const video = page.video();
    await context.close(); // flushes the webm
    const webm = await video.path();

    const mp4 = join(media, `${plan.repo}.mp4`);
    await ffmpeg([
      "-ss", ((tStart - t0) / 1000).toFixed(3), "-i", webm, "-t", (recordMs / 1000).toFixed(3),
      "-vf", `crop=${crop.w}:${crop.h}:${crop.x}:${crop.y},scale='min(${OUT_WIDTH},iw)':-2`, "-r", "30",
      "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "28", "-movflags", "+faststart", mp4,
    ]);
    return { video: `media/${plan.repo}.mp4`, poster: `media/${plan.repo}.jpg`, still: entry.still };
  } finally {
    await context.close().catch(() => {});
  }
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`timeout after ${ms}ms`)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * @param {{repo: string, siteUrl: string, selector: string|null}[]} plans
 * @returns {Promise<Record<string, {video?: string, poster?: string, still?: string, error?: string}>>}
 */
export async function captureAll(plans, { outDir, recordMs = 6000, settleMs = 500, siteTimeoutMs = 20_000, launch = defaultLaunch } = {}) {
  const manifest = {};
  await mkdir(join(outDir, "media"), { recursive: true });
  let browser;
  try {
    browser = await launch();
  } catch (err) {
    for (const p of plans) manifest[p.repo] = { error: `browser unavailable: ${err.message}` };
  }
  if (browser) {
    const tmp = await mkdtemp(join(tmpdir(), "pm-capture-"));
    try {
      for (const plan of plans) {
        const entry = {};
        try {
          manifest[plan.repo] = await withTimeout(captureOne(browser, plan, entry, { outDir, recordMs, settleMs, tmp }), siteTimeoutMs);
        } catch (err) {
          manifest[plan.repo] = { ...(entry.still ? { still: entry.still } : {}), error: err.message.split("\n")[0] };
        }
      }
    } finally {
      await browser.close().catch(() => {});
      await rm(tmp, { recursive: true, force: true });
    }
  }
  await writeFile(join(outDir, "media", "manifest.json"), JSON.stringify(manifest, null, 2));
  return manifest;
}
