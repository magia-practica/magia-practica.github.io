import { test } from "node:test";
import assert from "node:assert/strict";
import { planCaptures, attachMedia } from "../scripts/media.mjs";

const app = (repo, hero, image = null) => ({ repo, siteUrl: `https://s.test/${repo}/`, hero, image });

test("planCaptures: selectors and untagged, never url heroes, in order", () => {
  const plans = planCaptures([
    app("a", { kind: "selector", selector: ".stage" }),
    app("b", { kind: "url", url: "https://s.test/b/x.jpg" }),
    app("c", null),
  ]);
  assert.deepEqual(plans, [
    { repo: "a", siteUrl: "https://s.test/a/", selector: ".stage" },
    { repo: "c", siteUrl: "https://s.test/c/", selector: null },
  ]);
});

test("attachMedia: url image hero", () => {
  const out = attachMedia(app("a", { kind: "url", url: "https://x.test/a.jpg" }), undefined);
  assert.deepEqual(out.media, { video: null, poster: null, image: "https://x.test/a.jpg" });
});

test("attachMedia: url video hero uses still or app image as poster", () => {
  const v = { kind: "url", url: "https://x.test/a.mp4" };
  assert.deepEqual(attachMedia(app("a", v, "https://x.test/icon.png"), undefined).media,
    { video: "https://x.test/a.mp4", poster: "https://x.test/icon.png", image: "https://x.test/icon.png" });
  assert.deepEqual(attachMedia(app("a", v), { still: "media/a-still.webp" }).media,
    { video: "https://x.test/a.mp4", poster: "media/a-still.webp", image: "media/a-still.webp" });
  assert.equal(attachMedia(app("a", { kind: "url", url: "https://x.test/a.WEBM" }), undefined).media.video, "https://x.test/a.WEBM");
});

test("attachMedia: recorded video + poster", () => {
  const out = attachMedia(app("n", { kind: "selector", selector: ".stage" }), { video: "media/n.mp4", poster: "media/n.webp", still: "media/n-still.webp" });
  assert.deepEqual(out.media, { video: "media/n.mp4", poster: "media/n.webp", image: "media/n.webp" });
});

test("attachMedia: still after a failed recording", () => {
  const out = attachMedia(app("n", { kind: "selector", selector: ".x" }, "https://x.test/icon.png"), { still: "media/n-still.webp", error: "no element" });
  assert.deepEqual(out.media, { video: null, poster: null, image: "media/n-still.webp" });
});

test("attachMedia: falls back to app.image, then nothing", () => {
  assert.deepEqual(attachMedia(app("n", null, "https://x.test/icon.png"), undefined).media, { video: null, poster: null, image: "https://x.test/icon.png" });
  assert.deepEqual(attachMedia(app("n", null), { error: "timeout" }).media, { video: null, poster: null, image: null });
});

test("attachMedia does not mutate its input", () => {
  const a = app("n", null);
  const out = attachMedia(a, undefined);
  assert.notEqual(out, a);
  assert.equal("media" in a, false);
});
