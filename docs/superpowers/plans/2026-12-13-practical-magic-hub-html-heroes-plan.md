# Live HTML Heroes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show each app's `pm:hero` selector on the cinema stage as live, sandboxed HTML/CSS taken from the app's site at build time, instead of a recorded MP4.

**Architecture:** `capture.mjs` keeps opening each site at 1280×800, but instead of recording video it asks a new in-page function (`scripts/snapshot.mjs`) for a self-contained, script-free copy of the page with everything but the hero hidden, and writes it to `dist/media/<repo>-hero.html` next to the poster. `media.mjs` passes `{html, box}` through; `render.mjs` emits a clip window holding a 1280×800 sandboxed iframe (`data-src`, so nothing loads without the script), shifted to the hero's box; the template script loads, scales and pauses frames.

**Tech Stack:** Node 22 ES modules, `node:test`, Playwright 1.66 (Chromium), static HTML/CSS.

**Spec:** `docs/superpowers/specs/2026-12-13-practical-magic-hub-html-heroes-design.md` (amends `2026-12-13-practical-magic-hub-v2-design.md`).

## Global Constraints

- Capture viewport 1280×800 CSS px, `deviceScaleFactor` 2, `colorScheme: "light"`, `reducedMotion: "no-preference"`, 500 ms settle, 20 s per-site cap: unchanged.
- Snapshot file: `dist/media/<repo>-hero.html`; poster `media/<repo>.jpg`; still `media/<repo>-still.jpg`.
- Manifest entry for a captured selector: `{ html: "media/<repo>-hero.html", box: {x, y, width, height}, poster: "media/<repo>.jpg", still: "media/<repo>-still.jpg" }`. `box` is CSS px in the 1280×800 viewport, already clipped to it (same clip as `cropBox(box, VIEWPORT, 1)`).
- Snapshot contains no `<script>`, no `on*` attributes, no `javascript:` URLs; has `<base href="<siteUrl>">` and `<meta name="color-scheme" content="light">`.
- Pause class is `pm-paused` on the snapshot's `<html>`; rule: `html.pm-paused *,html.pm-paused *::before,html.pm-paused *::after{animation-play-state:paused!important;transition:none!important}`, plus the same declarations unconditionally inside `@media (prefers-reduced-motion:reduce)`.
- Stage iframe: `sandbox="allow-same-origin"` (never `allow-scripts`, never `allow-top-navigation`), `width="1280" height="800"`, `title=""`, `aria-hidden="true"`, `tabindex="-1"`, URL in `data-src` (the script sets `src`).
- Reduced motion: no frame is ever given a `src`; the poster shows.
- Tiles unchanged: poster or still, never live HTML or video.
- `pm:hero` URL heroes (image or `.mp4`/`.webm`) unchanged, including the `<video>` slide path.
- `ffmpeg` is no longer a dependency.
- Every value from a site is escaped in `render.mjs` (existing `escapeHtml`); box numbers are emitted via `Number(...)`.

## Review Focus

1. A hero whose page uses a media query or `vw` (Vaire `.flow` under 820 px, Nag `.stage` under 860 px) → renders as at 1280 px. Pinned in Task 1's fixture (`@media (max-width:900px)`).
2. A hero styled through a sibling selector (`.a + .stage`) → still styled. Pinned in Task 1's fixture.
3. A site whose markup includes `<script>`, `onclick=` or `href="javascript:…"` → none survive into the snapshot, and the frame can't run script anyway. Pinned in Task 1 and Task 3.
4. Pause button / hover / non-current slide → the frame's animation stops (`animation-play-state: paused`). Pinned in Task 4.
5. Reduced motion or no JS → no frame request at all, poster visible. Pinned in Task 4.

---

### Task 1: In-page snapshot builder

**Files:**
- Create: `scripts/snapshot.mjs`
- Create: `tests/fixtures/capture/hero.html`
- Create: `tests/snapshot.test.mjs`

**Interfaces:**
- Produces: `export function snapshotPage(arg: {selector: string, siteUrl: string, pauseCss: string}): {html: string, box: {x:number,y:number,width:number,height:number}} | {error: string}` — a self-contained function (no closure over module scope) meant to run via `page.evaluate(snapshotPage, arg)`. `box` is the element's raw `getBoundingClientRect()` (capture clips it). Also `export const PAUSE_CSS: string` (the Global Constraints rule, exact text).

- [ ] **Step 1: Write the fixture** `tests/fixtures/capture/hero.html`: body background `#f6f1e7`; an `<h1>` and a `<p class="a">` before `<figure class="stage">` (400×300 at left 600 px, top 100 px via normal flow or absolute — absolute as in `anim.html`); CSS `.a + .stage{outline:6px solid rgb(10,20,30)}`; `@media (max-width:900px){.stage{background:rgb(255,0,255)!important}}`; `.stage` animates `background` orange↔green over 2 s; a `<script>window.ran=1</script>`; a `<button onclick="x()">` and `<a href="javascript:alert(1)">` outside the stage; an `<img src="big.png" width="50" height="50">` outside the stage; inside the stage a `<span onmouseover="y()">`.

- [ ] **Step 2: Write the failing tests** in `tests/snapshot.test.mjs` (skip without Chromium, same pattern as `template.test.mjs`; serve fixtures with a local `http.createServer` as `capture.test.mjs` does). Each test: open `hero.html` at 1280×800, run `page.evaluate(snapshotPage, {selector: ".stage", siteUrl: base + "/hero/", pauseCss: PAUSE_CSS})`, then load the returned `html` into a fresh 1280×800 page with `setContent` and assert:
  - `snapshot keeps the hero at the same box`: `.stage` `getBoundingClientRect()` in the snapshot equals the returned `box` (±0.5 px), and `box` equals `{x:600,y:100,width:400,height:300}`.
  - `snapshot hides everything else`: `h1`, `p.a`, `button`, `a`, `img` have computed `visibility` `hidden`; `.stage` and its `span` are `visible`.
  - `sibling and media-query styles survive`: `.stage` computed `outline-color` is `rgb(10, 20, 30)`; computed background is not `rgb(255, 0, 255)` (media query resolves at 1280).
  - `no script survives`: returned `html` has no `<script`, no ` on[a-z]+=` attribute, no `javascript:`; and `window.ran` is undefined in the snapshot page.
  - `hidden media is not fetched`: the `img` outside the stage has no `src` attribute in the snapshot (its `width`/`height` attributes kept).
  - `head is set up`: `<base href="<base>/hero/">`, `<meta name="color-scheme" content="light">`, and a `<style>` containing `html.pm-paused` are present.
  - `pause works`: after `document.documentElement.classList.add("pm-paused")`, `.stage` computed `animation-play-state` is `paused`; without it, `running`.
  - `missing element`: selector `.nope` returns `{error: "not found"}`.

- [ ] **Step 3: Run** `node --test tests/snapshot.test.mjs` → FAIL (module missing).

- [ ] **Step 4: Implement `snapshotPage`** in `scripts/snapshot.mjs`. Approach: `document.querySelector(selector)` (catch invalid selector → `{error}`); read the rect; clone `document.documentElement` with `cloneNode(true)`; walk the live tree and the clone in parallel (same structure) so each clone node maps to a live node; in the clone: remove every `script`/`noscript` and any `<link>` that isn't `rel=stylesheet`/`preconnect`; strip every `on*` attribute and any `href`/`src`/`action`/`formaction` starting with `javascript:` (case-insensitive, after trimming); for each element that is not the hero, inside it, or an ancestor of it, set `style.visibility = "hidden"` (append to existing inline style) and, if it is `img`/`video`/`source`/`iframe`/`picture source`, remove `src`/`srcset`/`poster`; prepend to `<head>` `<base href>` and the color-scheme meta (remove any existing `<base>` and color-scheme meta first); append `<style>${pauseCss}</style>` to `<head>`; set `html,body{overflow:hidden}` via an appended style. Return `{ html: "<!DOCTYPE html>\n" + clone.outerHTML, box }`. Elements starting below 800 px may be removed (optional; don't change layout above).

- [ ] **Step 5: Run** `node --test tests/snapshot.test.mjs` → PASS.

- [ ] **Step 6: Commit** `feat: in-page hero snapshot builder`.

### Task 2: Capture writes snapshots instead of video

**Files:**
- Modify: `scripts/capture.mjs` (whole recording path)
- Modify: `tests/capture.test.mjs`

**Interfaces:**
- Consumes: `snapshotPage`, `PAUSE_CSS` from Task 1; existing `cropBox`.
- Produces: `captureAll(plans, opts) → Record<repo, {html?, box?, poster?, still?, error?}>` (Global Constraints shape). `recordMs` option removed.

- [ ] **Step 1: Update tests** in `tests/capture.test.mjs`: delete `avgColor`, `probe`, the ffmpeg/ffprobe availability checks (skip now only needs Chromium), and `recordMs` options. Replace `records a selector to mp4 + jpeg poster` with `snapshots a selector to html + jpeg poster`: `m.anim` deep-equals `{ html: "media/anim-hero.html", box: {x:600,y:100,width:400,height:300}, poster: "media/anim.jpg", still: "media/anim-still.jpg" }`; the html file exists, contains `.stage` and no `<script`; poster size > 0; manifest.json equals `m`. Replace the tall test: `m.tall.box` equals `{x:…, y:…, width:500, height:200}` with the fixture's x/y (clipped at 800 px). Other tests keep their assertions, with `m.x.video` checks becoming `m.x.html`.

- [ ] **Step 2: Run** `node --test tests/capture.test.mjs` → FAIL.

- [ ] **Step 3: Implement** in `captureOne`: drop `recordVideo`, the webm and ffmpeg; after the still and the visibility check (`cropBox(box, VIEWPORT, 1)` → null means `entry.error` as now), take the poster screenshot (clip from the crop, as now), then `page.evaluate(snapshotPage, {selector, siteUrl: plan.siteUrl, pauseCss: PAUSE_CSS})`; on `{error}` set `entry.error`; else write `media/<repo>-hero.html` and return `{html, box: {x:crop.x, y:crop.y, width:crop.w, height:crop.h}, poster, still}` (crop at scale 1 is the clipped CSS box). Update the header comment. Remove the `run`/`execFile`/`ffmpeg`/`mkdtemp`/`tmpdir` code that only video used.

- [ ] **Step 4: Run** `node --test tests/capture.test.mjs` → PASS.

- [ ] **Step 5: Commit** `feat: capture hero snapshots, drop video recording`.

### Task 3: Media chain and slide markup

**Files:**
- Modify: `scripts/media.mjs`, `scripts/render.mjs`, `scripts/build.mjs` (log label)
- Modify: `tests/media.test.mjs`, `tests/render.test.mjs`

**Interfaces:**
- Consumes: manifest entry shape from Task 2.
- Produces: `app.media = { video: string|null, poster: string|null, image: string|null, html: string|null, box: {x,y,width,height}|null }`. For a snapshot: `{video:null, html, box, poster, image: poster}`. Every other branch adds `html:null, box:null`.

- [ ] **Step 1: Tests.** `media.test.mjs`: replace `recorded video + poster` with `attachMedia: snapshot html + box + poster` (entry `{html:"media/n-hero.html", box:{x:1,y:2,width:3,height:4}, poster:"media/n.jpg", still:"media/n-still.jpg"}` → `{video:null, poster:"media/n.jpg", image:"media/n.jpg", html:"media/n-hero.html", box:{x:1,y:2,width:3,height:4}}`); add `html:null, box:null` to every other expected object. `render.test.mjs`: add `live slide`: media `{video:null, poster:"media/nag.jpg", image:"media/nag.jpg", html:"media/nag-hero.html", box:{x:600,y:100,width:400,height:300}}` → slide has `<div class="live"` with `style` containing `--w:400;--h:300;--x:600;--y:100`, an `<img` with `src="media/nag.jpg"`, an `<iframe` with `data-src="media/nag-hero.html"`, `sandbox="allow-same-origin"`, `width="1280"`, `height="800"`, `aria-hidden="true"`, `tabindex="-1"`, `title=""`, and **no** ` src=` attribute and no `allow-scripts`; a box value like `"1;color:red"` renders as `NaN`-free numbers (use `Number(...) || 0`); tiles for that app show `media/nag.jpg` and no `<iframe`. Existing video/image/monogram tests pass with the added nulls.
- [ ] **Step 2: Run** `node --test tests/media.test.mjs tests/render.test.mjs` → FAIL.
- [ ] **Step 3: Implement** `chooseMedia` snapshot branch (before the still fallback; requires `entry.html && entry.box && entry.poster`) and a `stage()` branch in `render.mjs` for `m.html`, producing the markup above (poster `<img>` first, then the `<iframe>`, both inside `.live`). In `build.mjs`'s log, label it `live`.
- [ ] **Step 4: Run** `npm test` → PASS (template tests may still pass unchanged).
- [ ] **Step 5: Commit** `feat: live hero slides in the media chain and markup`.

### Task 4: Stage CSS and slideshow script

**Files:**
- Modify: `site/template.html` (CSS near `.stage`, and the inline script)
- Modify: `tests/template.test.mjs`

**Interfaces:**
- Consumes: Task 3 markup (`.live` with `--w/--h/--x/--y`, `iframe[data-src]`).

- [ ] **Step 1: Tests** in `tests/template.test.mjs`, rendering two apps with live media pointing at a tiny same-origin snapshot served from a local server (a page with an animated `.stage` and the pause style; reuse Task 1's output or a literal):
  - `current live frame loads; others don't`: after load, slide 0's iframe has `src` equal to its `data-src`; slide 1's has no `src`.
  - `showing a slide loads it and pauses the other`: click rail link 1 → slide 1 frame gets `src`; slide 0 frame's `contentDocument.documentElement` has class `pm-paused`; slide 1's doesn't.
  - `pause button pauses the current frame`: click `.pause` → current frame root has `pm-paused`; click again → removed.
  - `reduced motion never loads frames`: context with `reducedMotion: "reduce"` → no iframe has `src`; poster `<img>` visible.
  - `scaled to fit`: the `.live` window's bounding width ≤ the `.stage` width and its aspect ratio equals 400/300 (±1%).
  - `no JS shows the poster`: with `javaScriptEnabled: false`, iframes have no `src` and computed `display:none`, poster visible.
- [ ] **Step 2: Run** `node --test tests/template.test.mjs` → FAIL.
- [ ] **Step 3: Implement.** CSS: `.live{position:absolute;left:50%;top:50%;width:calc(var(--w)*1px);height:calc(var(--h)*1px);overflow:hidden;transform:translate(-50%,-50%) scale(var(--s,1));transform-origin:center}` (poster `img` fills `.live`), `.live iframe{position:absolute;left:calc(var(--x)*-1px);top:calc(var(--y)*-1px);width:1280px;height:800px;border:0;display:none}`, `.js .live iframe[src]{display:block}`. Script: a `ResizeObserver` on each `.stage` sets `--s` = `min(stageW/w, stageH/h)` on its `.live`; in `play()`, for each slide's iframe: if `j === i && !still` and no `src`, set `src = dataset.src`; toggle `pm-paused` on `contentDocument?.documentElement` = `j !== i || paused || hovering || still` (also on the iframe's `load` event, so a late load gets the right state); hovering/pause changes call `play()` (today `arm()` alone runs on hover: make hover also refresh frames).
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat: stage loads, scales and pauses live heroes`.

### Task 5: Docs, CI, live check

**Files:**
- Modify: `README.md` (`pm:hero` row: "A CSS selector to show live on the hub, or an image/video to show"; Running it: drop `ffmpeg`), `.github/workflows/pages.yml` (remove the ffmpeg step and update the comment), `docs/superpowers/specs/2026-12-13-practical-magic-hub-v2-design.md` (one line under "Media chain": "Step 2 superseded by 2026-12-13-practical-magic-hub-html-heroes-design.md").
- Add: the spec and this plan.

- [ ] **Step 1:** Make the edits above.
- [ ] **Step 2: Live build:** `GITHUB_TOKEN=$(gh auth token) npm run build` → log shows `live` for Shade, Timber, Nag, Vaire and `image` for Rollcall; `dist/media/*-hero.html` exist with no `<script`.
- [ ] **Step 3: Look at it:** serve `dist/` and screenshot each slide at 1440×900 and 390×844 with Playwright; each hero matches its poster (Vaire two columns, Nag landscape stage), animates, and a paused slide is frozen. Save the screenshots for the PR description.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `docs: live heroes in README and CI`.
