import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "../scripts/build.mjs";
import { site, json } from "./helpers.mjs";

const templatePath = fileURLToPath(new URL("../site/template.html", import.meta.url));
const now = new Date("2026-12-13T12:00:00Z");
const repos = json("repos-page1");
const APPS = ["nag", "rollcall", "shade", "timber", "vaire"];

const res = (status, body, type = "application/json") => ({
  ok: status >= 200 && status < 300, status,
  headers: new Headers({ "content-type": type }),
  json: async () => body, text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
});

/** Routes a stub fetch by URL. `over` maps a URL substring to a handler that wins. */
function stubFetch(over = {}) {
  return async (url, init) => {
    for (const [needle, handler] of Object.entries(over)) if (url.includes(needle)) return handler(url, init);
    if (url.startsWith("https://api.github.com/orgs/")) return res(200, repos);
    const rel = /repos\/magia-practica\/([^/]+)\/releases\/latest$/.exec(url);
    if (rel) return res(200, { tag_name: "v1.0.0", published_at: "2026-12-10T00:00:00Z" });
    const s = /^https:\/\/magia-practica\.github\.io\/([^/]+)\/$/.exec(url);
    if (s && APPS.includes(s[1])) return res(200, site(s[1]), "text/html; charset=utf-8");
    return res(404, "nope", "text/html");
  };
}

const out = () => mkdtemp(join(tmpdir(), "hub-"));
const run = async (fetch) => { const outDir = await out(); return { outDir, result: await build({ fetch, token: "t", outDir, templatePath, now }) }; };
const exists = (p) => access(p).then(() => true, () => false);
const cardFor = (html, name) => [...html.matchAll(/<article class="app"[\s\S]*?<\/article>/g)].map((m) => m[0]).find((c) => c.includes(`>${name}</a></h2>`));

test("happy path", async () => {
  const { outDir, result } = await run(stubFetch());
  const html = await readFile(join(outDir, "index.html"), "utf8");
  assert.equal(result.apps.length, 5);
  assert.equal([...html.matchAll(/<article class="app"/g)].length, 5);
  assert.ok(await exists(join(outDir, ".nojekyll")));
  assert.ok(await exists(join(outDir, "favicon.svg")));
  assert.equal(await exists(join(outDir, "template.html")), false);
});

test("one site down", async () => {
  const fetch = stubFetch({ "github.io/shade/": async () => { throw Object.assign(new Error("timeout"), { name: "AbortError" }); } });
  const { outDir } = await run(fetch);
  const c = cardFor(await readFile(join(outDir, "index.html"), "utf8"), "Shade");
  assert.ok(c, "Shade card present");
  assert.match(c, /class="monogram"/);
});

test("site returning non-HTML is treated as down", async () => {
  const fetch = stubFetch({ "github.io/timber/": async () => res(200, { not: "html" }) });
  const { result } = await run(fetch);
  assert.equal(result.apps.find((a) => a.repo === "timber").name, "Timber");
});

test("release 404", async () => {
  const fetch = stubFetch({ "vaire/releases/latest": async () => res(404, {}) });
  const { result } = await run(fetch);
  const vaire = result.apps.find((a) => a.repo === "vaire");
  assert.equal(vaire.version, null);
  assert.equal(result.apps.at(-1).repo, "vaire", "unreleased sorts last");
});

test("api failure is fatal", async () => {
  const outDir = await out();
  await assert.rejects(build({ fetch: stubFetch({ "api.github.com/orgs/": async () => res(503, {}) }), outDir, templatePath, now }), /503/);
  assert.equal(await exists(join(outDir, "index.html")), false);
});

test("zero apps is fatal", async () => {
  const outDir = await out();
  const onlyTaps = repos.filter((r) => r.name.startsWith("homebrew"));
  await assert.rejects(build({ fetch: stubFetch({ "api.github.com/orgs/": async () => res(200, onlyTaps) }), outDir, templatePath, now }), /no apps/i);
  assert.equal(await exists(join(outDir, "index.html")), false);
});

test("site returning an HTML 404 page falls back to repo data", async () => {
  const fetch = stubFetch({ "github.io/nag/": async () => res(404, "<title>Page not found · GitHub Pages</title>", "text/html") });
  const { result } = await run(fetch);
  assert.equal(result.apps.find((a) => a.repo === "nag").name, "Nag");
});
