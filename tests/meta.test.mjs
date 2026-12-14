import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMeta } from "../scripts/meta.mjs";
import { site } from "./helpers.mjs";

test("nag: reads og tags", () => {
  const m = parseMeta(site("nag"));
  assert.equal(m.ogTitle, "Nag: notifications that stay on screen");
  assert.match(m.ogDescription, /^Type a reminder, press Return/);
  assert.equal(m.ogImage, "https://magia-practica.github.io/nag/icon.png");
  assert.equal(m.appleTouchIcon, "icon.png");
  assert.equal(m.icon, "favicon.png");
});

test("vaire: no og:title, title is 'What is Vairë'", () => {
  const m = parseMeta(site("vaire"));
  assert.equal(m.ogTitle, null);
  assert.equal(m.title, "What is Vairë");
});

test("quirky: attr order, quotes, case and entities", () => {
  const m = parseMeta(site("quirky"));
  assert.equal(m.ogTitle, "Tiny & Sharp");
  assert.equal(m.description, "Café app");
  assert.equal(m.icon, "/favicon.png");
});

test("numeric and named entities decode", () => {
  const m = parseMeta(`<meta name="application-name" content="Vair&euml; &#39;x&#39; &#x26; &lt;b&gt;">`);
  assert.equal(m.applicationName, "Vairë 'x' & <b>");
});

test("empty html -> all null", () => {
  const { pm, ...m } = parseMeta("");
  assert.deepEqual(Object.keys(m).sort(), ["appleTouchIcon", "applicationName", "description", "h1", "icon", "ogDescription", "ogImage", "ogTitle", "title"]);
  assert.ok(Object.values(m).every((v) => v === null));
  assert.ok(Object.values(pm).every((v) => v === null));
});

test("final: '>' inside a quoted attribute value", () => {
  assert.equal(parseMeta(`<meta name="description" content="Fast -> easy">`).description, "Fast -> easy");
});

test("final: commented-out tags are ignored", () => {
  const m = parseMeta(`<!-- <meta property="og:title" content="Old: x"> <title>Old</title> --><meta property="og:title" content="New: y"><title>New</title>`);
  assert.equal(m.ogTitle, "New: y");
  assert.equal(m.title, "New");
});

test("v2: reads pm tags and h1", () => {
  const m = parseMeta(site("tagged"));
  assert.equal(m.pm.price, "14-day trial · $5 once");
  assert.equal(m.pm.pricing, "trial");
  assert.equal(m.pm.hero, ".stage");
  assert.equal(m.pm.action2, "Buy for $5 | https://buy.polar.sh/x");
  assert.equal(m.h1, "Roll any window up into its title bar.");
});

test("v2: h1 strips inner tags", () => {
  assert.equal(parseMeta("<h1 class=x>Hi <em>there</em></h1>").h1, "Hi there");
});

test("v2: untagged page has all pm fields null", () => {
  const m = parseMeta(site("nag"));
  assert.deepEqual(Object.keys(m.pm).sort(), ["accent", "action", "action2", "brew", "headline", "hero", "platforms", "price", "pricing"]);
  assert.ok(Object.values(m.pm).every((v) => v === null));
});
