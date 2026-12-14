// Captures each app's hero for the cinema stage.
//
// For every plan: open the site at 1280×800 (device scale 2), take a still of the viewport, then,
// if there is a selector, save a poster of that element and a self-contained, script-free copy of
// the page showing only that element (scripts/snapshot.mjs). The hub shows the copy live in a
// sandboxed 1280×800 frame clipped to the element's box. Nothing here throws: a failure becomes
// {error} in the manifest and the page falls back down the media chain.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { snapshotPage, PAUSE_CSS } from "./snapshot.mjs";

const VIEWPORT = { width: 1280, height: 800 };
const SCALE = 2; // stills and posters are sharp (deviceScaleFactor 2)

/**
 * Clips a CSS-pixel box to the viewport, keeping fractions: the hub's window must match the hero
 * exactly, or a strip of page background shows along one edge and the hero is cut on the other.
 * @returns {{x:number,y:number,width:number,height:number}|null} null when less than 16px is visible.
 */
export function clipBox(box, viewport) {
  const x0 = Math.max(0, box.x);
  const y0 = Math.max(0, box.y);
  const x1 = Math.min(viewport.width, box.x + box.width);
  const y1 = Math.min(viewport.height, box.y + box.height);
  if (x1 - x0 < 16 || y1 - y0 < 16) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

async function defaultLaunch() {
  const { chromium } = await import("playwright");
  return chromium.launch();
}

/** Fills `entry` as it goes, so a later failure still leaves the still that was already saved. */
async function captureOne(browser, plan, entry, { outDir, settleMs }) {
  const media = join(outDir, "media");
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: SCALE,
    colorScheme: "light",
    reducedMotion: "no-preference",
  });
  try {
    const page = await context.newPage();
    await page.goto(plan.siteUrl, { waitUntil: "load" });
    // Web fonts move layout; measure only once they're in (or failed), then settle.
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    await page.waitForTimeout(settleMs);

    await page.screenshot({ path: join(media, `${plan.repo}-still.jpg`), type: "jpeg", quality: 80 });
    entry.still = `media/${plan.repo}-still.jpg`;
    if (!plan.selector) return entry;

    const handle = await page.$(plan.selector);
    const box = handle && (await handle.boundingBox());
    const clip = box && clipBox(box, VIEWPORT);
    if (!clip) {
      entry.error = `no element: ${plan.selector} ${handle ? "has no visible area" : "not found"}`;
      return entry;
    }
    await page.screenshot({ path: join(media, `${plan.repo}.jpg`), type: "jpeg", quality: 80, clip });
    const snap = await page.evaluate(snapshotPage, { selector: plan.selector, siteUrl: plan.siteUrl, pauseCss: PAUSE_CSS });
    if (snap.error) {
      entry.error = `snapshot failed: ${snap.error}`;
      return entry;
    }
    await writeFile(join(media, `${plan.repo}-hero.html`), snap.html);
    return {
      html: `media/${plan.repo}-hero.html`,
      box: clip,
      poster: `media/${plan.repo}.jpg`,
      still: entry.still,
    };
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
 * @returns {Promise<Record<string, {html?: string, box?: {x:number,y:number,width:number,height:number}, poster?: string, still?: string, error?: string}>>}
 */
export async function captureAll(plans, { outDir, settleMs = 500, siteTimeoutMs = 20_000, launch = defaultLaunch } = {}) {
  const manifest = {};
  await mkdir(join(outDir, "media"), { recursive: true });
  let browser;
  try {
    browser = await launch();
  } catch (err) {
    for (const p of plans) manifest[p.repo] = { error: `browser unavailable: ${err.message}` };
  }
  if (browser) {
    try {
      for (const plan of plans) {
        const entry = {};
        try {
          manifest[plan.repo] = await withTimeout(captureOne(browser, plan, entry, { outDir, settleMs }), siteTimeoutMs);
        } catch (err) {
          manifest[plan.repo] = { ...(entry.still ? { still: entry.still } : {}), error: err.message.split("\n")[0] };
        }
      }
    } finally {
      await browser.close().catch(() => {});
    }
  }
  await writeFile(join(outDir, "media", "manifest.json"), JSON.stringify(manifest, null, 2));
  return manifest;
}
