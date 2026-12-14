import { test } from "node:test";
import assert from "node:assert/strict";
import { isApp, listOrgRepos, sortApps } from "../scripts/discover.mjs";
import { json } from "./helpers.mjs";

test("isApp filters the real org listing", () => {
  const names = json("repos-page1").filter(isApp).map((r) => r.name).sort();
  assert.deepEqual(names, ["nag", "rollcall", "shade", "timber", "vaire"]);
});

test("isApp excludes archived, private and the hub itself", () => {
  const base = { private: false, archived: false, has_pages: true };
  assert.equal(isApp({ ...base, name: "x" }), true);
  assert.equal(isApp({ ...base, name: "x", archived: true }), false);
  assert.equal(isApp({ ...base, name: "x", private: true }), false);
  assert.equal(isApp({ ...base, name: "x", has_pages: false }), false);
  assert.equal(isApp({ ...base, name: "magia-practica.github.io" }), false);
});

const res = (status, body, headers = {}) => ({
  ok: status >= 200 && status < 300, status,
  headers: new Headers(headers), json: async () => body, text: async () => JSON.stringify(body),
});

test("listOrgRepos paginates and sends auth", async () => {
  const seen = [];
  const fetch = async (url, init) => {
    seen.push({ url, init });
    return url.includes("page=2")
      ? res(200, [{ name: "b" }])
      : res(200, [{ name: "a" }], { link: '<https://api.github.com/orgs/magia-practica/repos?type=public&per_page=100&page=2>; rel="next", <https://api.github.com/orgs/magia-practica/repos?type=public&per_page=100&page=2>; rel="last"' });
  };
  const repos = await listOrgRepos({ fetch, token: "t0k" });
  assert.deepEqual(repos.map((r) => r.name), ["a", "b"]);
  assert.equal(seen.length, 2);
  assert.match(seen[0].url, /type=public&per_page=100/);
  assert.equal(seen[0].init.headers.Authorization, "Bearer t0k");
  assert.equal(seen[0].init.headers.Accept, "application/vnd.github+json");
});

test("listOrgRepos sends no auth header without a token", async () => {
  let headers;
  await listOrgRepos({ fetch: async (u, init) => { headers = init.headers; return res(200, []); } });
  assert.equal("Authorization" in headers, false);
});

test("listOrgRepos throws on non-2xx", async () => {
  await assert.rejects(listOrgRepos({ fetch: async () => res(500, {}) }), /500/);
});

test("sortApps: newest release first, unreleased last A-Z", () => {
  const apps = [
    { name: "Zed", releasedAt: null },
    { name: "Old", releasedAt: "2026-12-01T00:00:00Z" },
    { name: "Alpha", releasedAt: null },
    { name: "New", releasedAt: "2026-12-13T00:00:00Z" },
  ];
  const sorted = sortApps(apps);
  assert.deepEqual(sorted.map((a) => a.name), ["New", "Old", "Alpha", "Zed"]);
  assert.equal(apps[0].name, "Zed", "input untouched");
});
