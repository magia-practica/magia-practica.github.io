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
  const m = parseMeta("");
  assert.deepEqual(Object.keys(m).sort(), ["appleTouchIcon", "applicationName", "description", "icon", "ogDescription", "ogImage", "ogTitle", "title"]);
  assert.ok(Object.values(m).every((v) => v === null));
});

test("final: '>' inside a quoted attribute value", () => {
  assert.equal(parseMeta(`<meta name="description" content="Fast -> easy">`).description, "Fast -> easy");
});

test("final: commented-out tags are ignored", () => {
  const m = parseMeta(`<!-- <meta property="og:title" content="Old: x"> <title>Old</title> --><meta property="og:title" content="New: y"><title>New</title>`);
  assert.equal(m.ogTitle, "New: y");
  assert.equal(m.title, "New");
});
