# Practical Magic hub v2: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the v1 hub page with a cinema hero that rotates through the apps and plays each app's recorded hero, followed by a bento grid of tiles with price badges and action buttons. Each app site supplies the data in `pm:` meta tags.

**Architecture:**
- v1's pipeline stays: discover → fetch → resolve → render.
- `resolveApp` also reads the `pm:` tags.
- A new `capture.mjs` uses Playwright and ffmpeg to record or screenshot each app's hero into `dist/media/`, and returns a manifest.
- `build.mjs` injects the capture step, so tests stub it.
- `render.mjs` emits the hero slides, the rail, the bento tiles and the hidden tap band into a new template with one small inline script.

**Tech Stack:**
- Node 22 with built-in `node:test`.
- `playwright` as the project's only dependency (a devDependency), used only by `capture.mjs`.
- `ffmpeg` and `ffprobe` on the PATH (Homebrew locally; apt in CI).
- GitHub Actions and Pages.

**Spec:** `docs/superpowers/specs/2026-12-13-practical-magic-hub-v2-design.md`. v1's spec, `docs/superpowers/specs/2026-12-13-practical-magic-hub-design.md`, still governs discovery, name and pitch chains, sorting and failure handling.

## Global Constraints

- **Tags:** `pm:price`, `pm:pricing`, `pm:headline`, `pm:action`, `pm:action-2`, `pm:brew`, `pm:platforms`, `pm:accent`, `pm:hero`, all read from `<meta name="…" content="…">`.
- **Pricing values:** `free | open-source | trial | paid`. Any other value is ignored. When `pm:pricing` is absent and `pm:price` is present, a price starting "Free" (case-insensitive) counts as `free`, anything else as `paid`.
- **No `pm:price` → no badge.** Never invent a price.
- **Actions:** `Label | URL`, split on the **last** `|`. The URL is resolved against `siteUrl` through v1's http(s)-only `absolute()`. An action with a bad or missing URL or an empty label is dropped.
  - Primary fallback: `{label:"Visit site", url:siteUrl}`.
  - Secondary fallback: `{label:"Releases", url:releasesUrl}` if a release exists, else none.
- **Accent:** must match `^#[0-9a-fA-F]{6}$`, else it falls back to `hsl(<monogram hue> 55% 45%)`.
- **Hero:** a URL if it ends in `.png|.jpg|.jpeg|.webp|.gif|.mp4|.webm` (case-insensitive) or contains `/`; otherwise a CSS selector.
- **Platforms:** `pm:platforms` (space-separated, filtered to `macos windows linux` and kept in that order); else repo topics (v1); else `[]`.
- **Headline:** `pm:headline` → the first `<h1>` text (tags stripped, decoded) → pitch.
- **Capture:**
  - viewport 1280×800, deviceScaleFactor 2, light colour scheme;
  - settle for 500 ms, then record 6 s;
  - 20 s cap per site;
  - output: H.264 MP4, muted, `yuv420p`, `+faststart`, 960 px wide with even height;
  - the poster is WebP;
  - files go to `dist/media/<repo>.mp4|.webp` and `dist/media/<repo>-still.webp`;
  - the manifest goes to `dist/media/manifest.json`.
- **Media chain:**
  1. `pm:hero` is a URL → use it.
  2. Recorded video plus poster.
  3. Still screenshot.
  4. `app.image` (v1 chain).
  5. Monogram.
  - No `pm:hero` → capture a still only.
- **Behaviour:**
  - the hero advances every 6000 ms, pauses while hovered, and has a visible pause button;
  - `prefers-reduced-motion` → no auto-advance, and posters are shown instead of video;
  - only the current slide's `<video>` plays, and the others use `preload="none"`;
  - without JS, slide 1 shows and the rail entries are `<a href="#app-<repo>">` to the tiles.
- **Script:** one inline `<script>` in the template, with no `src`. No third-party scripts, and fonts as in v1.
- **Tap band:** rendered only if `SHOW_TAP_BAND` (in `config.mjs`) is `true`. It ships as `false`.
- **Bento:** the first two apps in sorted order get large tiles (`class="tile big"`), the rest normal tiles. Each tile has `id="app-<repo>"`.
- **Failure:** capture never fails the build. Discovery and zero-app failures still do (v1).
- **Escaping:** every value goes through `escapeHtml`, and URLs must be http(s).
- **Limits:** page weight without videos under 1.5 MB; CI build under about 4 minutes.

## Review Focus

1. **Malformed action tags**: no `|`, a `javascript:` URL, a label that itself contains `|`. Bad URLs are dropped and the fallback button is used; a label with a pipe keeps everything before the last `|`. → Task 1 tests.
2. **The hero selector matches a zero-size, off-screen or larger-than-viewport element.** The crop is clipped to the viewport with even dimensions. A zero-size or missing element gives a still plus `error`, with no exception. → Task 3 tests.
3. **One site hangs or never settles.** The 20 s cap gives `{error:"timeout"}` for that app, and the other apps are still captured. → Task 3 test.
4. **Without JavaScript or with reduced motion**, slide 1 is visible, no video autoplays, and the rail entries are working anchors. → Task 4 tests (markup) and Task 5 (headless check with JS disabled).
5. **A light accent colour** (e.g. `#f5f0e0`) makes white button text unreadable. The button text colour is chosen by luminance: dark text when relative luminance is above 0.5. → Task 1 test (`accentInk`).

---

### Task 1: Read the `pm:` tags into the App

**Files:**
- Modify: `scripts/meta.mjs` (add `h1` and the `pm` object), `scripts/resolve.mjs` (new App fields)
- Test: `tests/meta.test.mjs`, `tests/resolve.test.mjs`
- Create: `tests/fixtures/sites/tagged.html`, a copy of `shade.html` with all nine tags added:
  - `pm:action-2` is `Buy for $5 | https://buy.polar.sh/x`;
  - `pm:action` is `Download free trial | https://github.com/magia-practica/shade/releases/latest`;
  - `pm:hero` is `.stage`.

**Interfaces:**
- Consumes: v1's `parseMeta` and `resolveApp`.
- Produces: `parseMeta` adds `h1: string|null` and `pm: {price, pricing, headline, action, action2, brew, platforms, accent, hero}`, each a `string|null`.
- Produces: `parseAction(value: string|null, siteUrl: string) -> {label, url}|null`, exported from `resolve.mjs`.
- Produces: `accentInk(hex: string) -> "#ffffff"|"#1f1a2e"`, exported from `resolve.mjs`.
- Produces: App gains these fields:
  - `price: string|null`, `pricing: "free"|"open-source"|"trial"|"paid"|null`;
  - `headline: string`, `actions: {label,url}[]` (length 1–2, primary first);
  - `brew: string|null`, `accent: string` (a CSS colour), `accentInk: string`;
  - `hero: {kind:"url", url:string} | {kind:"selector", selector:string} | null`.
  - `platforms` now prefers `pm:platforms`.

- [ ] **Step 1: Write the failing tests.**
  - `meta: reads pm tags and h1`: on the tagged fixture, `m.pm.price === "14-day trial · $5 once"`, `m.pm.hero === ".stage"`, and `m.h1 === "Roll any window up into its title bar."`.
  - `meta: h1 strips inner tags`: `<h1>Hi <em>there</em></h1>` → `"Hi there"`.
  - `resolve: tagged app`: the tagged fixture gives:
    - `price` as above, `pricing "trial"`;
    - `actions[0]` = the release URL and `actions[1].label === "Buy for $5"`;
    - `brew` set, `platforms ["macos"]`, `accent "#b9560f"`;
    - `hero {kind:"selector", selector:".stage"}`.
  - `resolve: untagged app` (the nag fixture):
    - `price null`, `pricing null`, `hero null`;
    - `headline "The reminder that won’t take the hint."`;
    - `actions` = `[{label:"Visit site", url:siteUrl}]`, with a second `Releases` entry when a release is passed.
  - `pricing inference`: `pm:price "Free"` and no `pm:pricing` → `"free"`. `"$5 once"` → `"paid"`. `pm:pricing "bogus"` with price "$5" → `"paid"`.
  - `parseAction`:
    - `"Buy | https://x.test/a"` → `{label:"Buy", url:"https://x.test/a"}`;
    - `"A | B | /dl"` → `{label:"A | B", url:siteUrl+"dl"}`;
    - `"No pipe"`, `"X | javascript:alert(1)"` and `" | https://x.test"` → `null`.
  - `hero kinds`: `"img/list-light.jpg"` → `{kind:"url", url:<absolute>}`. `"hero.MP4"` → url. `".stage"` → selector. `"#hero > figure"` → selector. `"javascript:x/y"` → `null`.
  - `accent`: `"#B9560F"` is kept; `"red"` and `"#fff"` fall back to an `hsl(` string.
  - `accentInk`: `accentInk("#f5f0e0") === "#1f1a2e"` and `accentInk("#5b3fa8") === "#ffffff"`.
- [ ] **Step 2: Run `npm test`.** Expected: the new tests FAIL. All v1 tests still pass.
- [ ] **Step 3: Implement.**
  - Extend `parseMeta`. Match `pm:*` keys, mapping `pm:action-2` to `action2`. `h1` is the first `<h1>`, with inner tags removed, decoded and whitespace collapsed.
  - Add the App fields in `resolveApp`, following the Global Constraints.
  - `accentInk` uses WCAG relative luminance with a 0.5 threshold. For an `hsl(` fallback accent, `accentInk` returns `"#ffffff"`.
- [ ] **Step 4: Run `npm test`.** Expected: all PASS.
- [ ] **Step 5: Commit** `feat: read pm: tags (price, actions, hero, accent) into app data`.

### Task 2: Capture planning and the media chain

**Files:**
- Create: `scripts/media.mjs`
- Test: `tests/media.test.mjs`

**Interfaces:**
- Consumes: App (Task 1).
- Produces: `planCaptures(apps: App[]) -> {repo, siteUrl, selector: string|null}[]`. It returns one entry per app whose `hero?.kind !== "url"`; `selector` is null when there's no hero tag, meaning a still only.
- Produces: `attachMedia(app: App, entry: ManifestEntry|undefined) -> App & {media: Media}`. The types:
  - `Media = {video: string|null, poster: string|null, image: string|null}`. Paths are relative to `dist/` (e.g. `media/nag.mp4`) or absolute URLs.
  - `ManifestEntry = {video?, poster?, still?, error?}`.

- [ ] **Step 1: Write the failing tests.**
  - `planCaptures`: for apps with hero `selector`, `url` and `null` → two entries, selectors `".stage"` and `null`, in input order.
  - `attachMedia` chain:
    - url hero `https://x.test/a.jpg` → `{video:null, poster:null, image:"https://x.test/a.jpg"}`;
    - url hero `…/a.mp4` → `video` is that URL, and `poster` is `entry.still ?? app.image`;
    - entry `{video:"media/n.mp4", poster:"media/n.webp"}` → those values with `image:"media/n.webp"`;
    - entry `{still:"media/n-still.webp", error:"no element"}` → `image` is the still, `video:null`;
    - no entry and `app.image` set → `image` is `app.image`;
    - nothing → all null.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** both functions as pure functions in `scripts/media.mjs`.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: capture planning and hero media fallback chain`.

### Task 3: Record heroes with Playwright and ffmpeg

**Files:**
- Modify: `package.json`. Add the devDependency `"playwright": "1.66.0"` (exact) and the script `"capture:install": "playwright install chromium"`.
- Create: `scripts/capture.mjs`
- Test: `tests/capture.test.mjs` and `tests/fixtures/capture/` (`anim.html`: a 400×300 `.stage` with a CSS keyframe colour animation; `static.html`: no `.stage`; `tall.html`: a `.stage` 2000 px tall starting at y=600)

**Interfaces:**
- Consumes: `planCaptures` output.
- Produces: `async captureAll(plans, {outDir, recordMs = 6000, settleMs = 500, siteTimeoutMs = 20000}) -> Record<repo, ManifestEntry>`.
  - Writes media files and `${outDir}/media/manifest.json`.
  - Never throws: every per-site failure becomes `{error: string}`, plus `still` if one was taken.
  - Launching the browser can fail, for example when Chromium isn't installed. Then every entry is `{error:"browser unavailable: …"}`.
- Produces: `cropBox(box: {x,y,width,height}, viewport: {width,height}, scale: number) -> {x,y,w,h}|null`.
  - Clips the box to the viewport, multiplies by `scale` and floors to even integers.
  - Returns `null` if the clipped area is under 16 px in either dimension.

- [ ] **Step 1: Write the failing tests.**
  - Unit test of `cropBox`:
    - `({x:655,y:88,width:545,height:544},{1280,800},2)` → `{x:1310,y:176,w:1090,h:1088}`;
    - the tall box → `h` is clipped to `(800-600)*2 = 400`;
    - `{width:0}` → `null`;
    - `x:-50,width:100` → `x:0,w:100`.
  - Integration tests. They serve `tests/fixtures/capture/` with `node:http` on an ephemeral port. If `ffmpeg`/`ffprobe` aren't on the PATH or Chromium isn't installed, they're skipped with `t.skip("…")`, and the skip reason is printed.
    - `records a selector`: the plan `{repo:"anim", selector:".stage"}` gives a manifest entry with `video:"media/anim.mp4"` and `poster:"media/anim.webp"`. `ffprobe` shows codec `h264`, width `960`, an even height, and a duration between 5.5 and 6.5 s. The poster file is larger than 0 bytes.
    - `missing selector → still + error`: `static.html` with `.stage` gives `{still:"media/static-still.webp", error:/no element/}` and no video.
    - `no selector → still only`: `{still}` with no error.
    - `hanging site`: a route that never responds, with `siteTimeoutMs:3000`, gives `{error:/timeout/}`. Another plan in the same call still succeeds.
- [ ] **Step 2: Run `npm i && npx playwright install chromium && npm test`.** Expected: `cropBox` and the integration tests FAIL, because the module is missing.
- [ ] **Step 3: Implement.**
  - Use one browser and one context per site, with `recordVideo: {dir: tmp, size: {width:2560, height:1600}}`, `deviceScaleFactor: 2` and `colorScheme: "light"`.
  - Record `t0` when the context is created. `goto` with `waitUntil: "load"`, then wait `settleMs` and record `tStart`.
  - Get the element's box. Take an element screenshot as a PNG to use for the poster. Wait `recordMs`, then close the context to flush the webm.
  - Run ffmpeg: `-ss (tStart-t0)/1000 -t recordMs/1000 -i in.webm -vf crop=w:h:x:y,scale=960:-2 -an -c:v libx264 -pix_fmt yuv420p -movflags +faststart -crf 28 out.mp4`.
  - Convert the poster PNG and the still PNG to WebP with ffmpeg: `-c:v libwebp -quality 80`.
  - The still is a full 1280×800 viewport screenshot. It's taken for every plan, before recording.
  - Wrap each site in a `Promise.race` with `siteTimeoutMs`.
  - Delete the temp files.
- [ ] **Step 4: Run `npm test`.** Expected: PASS, with no skips locally.
- [ ] **Step 5: Commit** `feat: record app heroes to mp4/webp with Playwright and ffmpeg`.

### Task 4: Cinema hero and bento template and renderer

**Files:**
- Modify: `site/template.html` (rewritten), `scripts/render.mjs`, `scripts/config.mjs` (`export const SHOW_TAP_BAND = false;`)
- Test: `tests/render.test.mjs` (rewritten. The v1 assertions that still apply carry over: escaping, version line and date format, platforms label, year/brand/canonical, and no hardcoded host in the template.)

**Interfaces:**
- Consumes: App with `media` (Tasks 1–2) and `SHOW_TAP_BAND`.
- Produces: `renderPage(apps, template, {now, showTapBand = SHOW_TAP_BAND}) -> string`. It fills these markers: `<!--HERO-SLIDES-->`, `<!--HERO-RAIL-->`, `<!--TILES-->`, `<!--TAPBAND-->`, `<!--YEAR-->`, `<!--BASE-->`.
- Produces: the markup contract the inline script relies on:
  - `.cinema [data-slide]` elements; slide 0 has `class="slide on"`, the others `class="slide"` and the `hidden` attribute;
  - `.rail a[data-i]`, with `href="#app-<repo>"`;
  - `button.pause` with `aria-pressed`;
  - `.tile` with `id="app-<repo>"`;
  - `button.copy[data-copy]`.

- [ ] **Step 1: Write the failing tests.**
  - `one slide and one tile per app, same order`: three apps → 3 `data-slide` and 3 `class="tile`. The first two tiles have `class="tile big"` and the third `class="tile"`.
  - `slide 0 visible without JS`: the first slide has `class="slide on"` and no `hidden`; the others have `hidden`.
  - `video slide`:
    - media video `media/nag.mp4` with poster → `<video` with `muted`, `playsinline`, `loop`, `poster="media/nag.webp"`;
    - the first slide has `preload="metadata"`, the others `preload="none"`;
    - no slide has an `autoplay` attribute (the script starts playback).
  - `image slide`: `media.image` → `<img` with `alt=""`.
  - `nothing` → a `.monogram` on the stage.
  - `tiles never autoplay video`: for an app with `media.video`, its tile has no `<video>`. The tile's `<img src>` is `media.poster`, or `media.image` if there's no poster.
  - `price badge`: `pricing "trial"` → `class="price trial"` containing the escaped price. With `price null` there's no `class="price`. `free` and `open-source` → `class="price free"`.
  - `actions`:
    - two actions → two links, the first `class="btn p"` and the second `class="btn s"`, with escaped hrefs;
    - the primary button has `style="--a:<accent>;--ai:<accentInk>"`.
  - `brew`: the tile shows `<code>` with the command and a `button.copy` whose `data-copy` equals the command. The hero caption has no `<code>`.
  - `tile shows version line and platforms`, as in v1.
  - `tap band`: hidden by default. With `showTapBand:true` it contains `brew tap magia-practica/tap`.
  - `script`: exactly one `<script>` with no `src` attribute; no `<script src`.
  - `escapes`: a `pm:` price `<b>x</b>` and a headline with quotes come out escaped.
  - `template has no host`, and `rail anchors`: `href="#app-nag"`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Write the template and renderer.**
  - **Template.** It follows the approved mockups: `hero-layouts-v2.html` option B and `below-hero.html` option B. Copy their palette, spacing and type.
    - Cinema section: always dark. The stage is 16:7.5 at 640 px and up and 4:3 below that. The accent glow is `radial-gradient(color-mix(in srgb, var(--a) 45%, #1c1829), #0d0b15)`.
    - Caption: name, badge, headline, buttons.
    - Rail: names with a 6 s progress bar, plus the pause button.
    - Then the intro line (v1 copy), the bento grid (`repeat(6,1fr)`: big tiles span 3 columns and normal tiles span 2 at 900 px and up; 1 column below 640 px), the tap band marker and the footer.
    - The bento grid and the page follow `prefers-color-scheme`. The cinema section stays dark.
  - **Inline script.** It must stay under 2 KB minified-ish. It handles:
    - rotation every 6000 ms;
    - pausing on hover and on focus within the cinema;
    - toggling the pause button;
    - clicking a rail entry, which shows that slide and calls `preventDefault`;
    - playing only the current slide's video, after setting `preload="auto"` on it;
    - reduced motion: no auto-advance and no video playback;
    - copy buttons, using `navigator.clipboard.writeText` and briefly showing "Copied".
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: cinema hero and bento grid`.

### Task 5: Build integration, CI, and a local check against tagged fixtures

**Files:**
- Modify: `scripts/build.mjs`, `.github/workflows/pages.yml`, `README.md` (document the `pm:` tags table from the spec)
- Test: `tests/build.test.mjs`

**Interfaces:**
- Consumes: `planCaptures`, `captureAll`, `attachMedia`, `renderPage`.
- Produces: `build({fetch, token, outDir, templatePath, now, capture = captureAll})`. Discovery and resolution run as in v1. Then:
  1. `manifest = await capture(planCaptures(apps), {outDir})`, inside try/catch; a throw becomes `{}`;
  2. `apps.map(a => attachMedia(a, manifest[a.repo]))`;
  3. render;
  4. write.
  - `index.html` is still written last.
  - Capture writes only under `outDir/media/` and runs after discovery succeeds. A discovery failure therefore still leaves `outDir` without an `index.html`.

- [ ] **Step 1: Write the failing tests.**
  - `capture result reaches the page`: a stub capture returns `{nag:{video:"media/nag.mp4", poster:"media/nag.webp"}}` → `index.html` contains `media/nag.mp4`.
  - `capture throwing doesn't fail the build`: the stub throws → the build succeeds with 5 tiles.
  - `capture receives plans`: the stub records its `plans` argument → 5 entries, and the tagged fixture's selector reaches its entry. To set this up, serve `tagged.html` as shade's site in the stub fetch.
  - The v1 tests (`api failure is fatal`, `zero apps is fatal`) still pass, and the stub capture is never called in them.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** the build changes. The CLI path uses the real `captureAll`.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Update `pages.yml`.**
  - After `setup-node`, add these steps: `npm ci`, `sudo apt-get update && sudo apt-get install -y ffmpeg`, `npx playwright install --with-deps chromium`.
  - The existing `npm test` and `npm run build` steps stay.
  - Add `timeout-minutes: 15` to the job.
  - Check it with `actionlint`. Expected: no output.
- [ ] **Step 6: Local end-to-end check** against tagged fixtures (the live sites don't have tags yet).
  - Serve `tests/fixtures/sites/` and the five fetched live sites, with tags injected from the spec's draft table, using a small script under `.superpowers/` that's never committed.
  - Point a one-off `build()` call at them with the real `captureAll`.
  - Expected:
    - videos for Nag, Timber and Shade (`.stage`) and for Vairë (`.flow`);
    - an image for Roll Call (`img/list-light.jpg`);
    - five price badges;
    - `dist/` under 1.5 MB excluding `*.mp4`.
  - Take screenshots at 1280 and 375 px, light and dark, and one with JS disabled (`--blink-settings=scriptEnabled=false`). Check that slide 1 shows, the rail links are anchors, and there's no horizontal scroll at 375 px.
- [ ] **Step 7: Commit** `feat: wire hero capture into the build; CI installs Chromium and ffmpeg`.

### Task 6: Tag pull requests on the five app sites

**Files (one branch, `hub/pm-tags`, and one PR per repo):**
- `magia-practica/nag` → `site/index.html`
- `magia-practica/timber` → `site/index.html`
- `magia-practica/shade` → `site/index.html`
- `magia-practica/vaire` → `site/index.html`
- `magia-practica/rollcall` → `docs/index.html`

- [ ] **Step 1: Add each site's tags** in `<head>`, from the spec's draft table:
  - `pm:action` URLs are each repo's `https://github.com/magia-practica/<repo>/releases/latest`;
  - Timber's and Shade's `pm:action-2` use the `buy.polar.sh` links already on their sites;
  - `pm:brew` is set for Nag, Timber, Shade and Roll Call (`brew install --cask magia-practica/rollcall/roll-call` until the tap merge);
  - `pm:platforms` is `macos` for Nag, Timber and Shade, and `macos windows linux` for Vairë and Roll Call;
  - `pm:accent` per site: Nag `#e0590f`, Timber `#2f6b3c`, Shade `#b9560f`, Vairë `#1f2fd6`, Roll Call `#8a2c5a`.
- [ ] **Step 2: Check the tags parse.** Run `parseMeta` and `resolveApp` from this repo against each edited file. Expected: price, actions and hero are all non-null, and no action is dropped.
- [ ] **Step 3: Push the branches and open the PRs.** Each body lists the tags with a one-line meaning and links the hub README's tag table. Timber's PR asks the user to add the license amount to `pm:price` if they want it shown.

### Task 7: Release after the tag PRs merge

- [ ] **Step 1: Wait** until the user reports the tag PRs merged and each site's Pages deploy is done.
- [ ] **Step 2: Run a local build against the live sites:** `GITHUB_TOKEN=$(gh auth token) npm run build`. Expected:
  - 5 apps, each with a price;
  - video for Nag, Timber, Shade and Vairë; image for Roll Call;
  - names include "Vairë", once vaire#17 is merged.
- [ ] **Step 3: Push `main`.** Watch the run with `gh run watch`. Expected: success in under 4 minutes.
- [ ] **Step 4: Verify the live page:**
  - `curl -s https://magia-practica.github.io/ | grep -c 'data-slide'` → `5`;
  - each `media/*.mp4` returns 200 with `content-type: video/mp4`;
  - a headless screenshot of the live page at 1280 px looks like the local check.
