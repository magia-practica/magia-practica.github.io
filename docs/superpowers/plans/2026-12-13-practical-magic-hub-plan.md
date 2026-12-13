# Practical Magic hub: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish a static "Practical Magic" hub at `https://magia-practica.github.io/`. A scheduled GitHub Actions build finds every public `magia-practica` repo that has a Pages site and links to each app's own site.

**Architecture:** A Node script with no dependencies does the whole build: discover repos → fetch each site's HTML and latest release → resolve card data through a fallback chain → render `site/template.html` → write `dist/`. A Pages workflow runs it on a schedule, on dispatch and on push, and deploys `dist/`. Each module is a pure function that takes `fetch` as a parameter, so every test runs offline against fixtures.

**Tech Stack:** Node 22, ES modules, built-in `fetch`, built-in `node:test` and `node:assert`. No npm dependencies. GitHub Actions and GitHub Pages (Actions build type).

**Spec:** `docs/superpowers/specs/2026-12-13-practical-magic-hub-design.md`. It starts out as `/private/tmp/claude-501/-Users-kpoorman-orca-workspaces-nag-lingcod/96dadbbc-8f5a-45c4-bc68-5f49df3b1299/scratchpad/2026-12-13-practical-magic-hub-design.md` and gets copied into the repo in Task 1.

**Local repo path:** `/Users/kpoorman/src/magia-practica.github.io`. Everything stays local until Task 6, which creates the GitHub repo after the user confirms.

## Global Constraints

- **Org:** `magia-practica`. **Hub repo:** `magia-practica/magia-practica.github.io`.
- **Base URL:** one constant, `SITE_BASE = "https://magia-practica.github.io"`, in `scripts/config.mjs`. No other file hardcodes the host. (There's no custom domain now; a later switch should be a one-line change.)
- **App rule:** `repo.private === false && repo.has_pages === true && repo.archived === false && repo.name !== "magia-practica.github.io"`.
- **Name chain:** `meta[name=application-name]` → `og:title` text before the first `:` → `<title>` text before the first `:` → repo name, title-cased.
- **Pitch chain:** `og:description` → `meta[name=description]` → repo `description` → `""`.
- **Image chain:** `og:image` → `apple-touch-icon` → `rel=icon` → `<siteUrl>icon.png` if a HEAD returns 200 → `null` (render a monogram).
- **Site URL:** repo `homepage` if it isn't empty, else `${SITE_BASE}/${repo.name}/`. Always end it with `/`.
- **Order:** newest `published_at` first; apps with no release go last, sorted A–Z by name.
- **Platforms:** the repo topics found in `["macos","windows","linux"]`, in that order; hide when there are none.
- **Timeouts:** every network call is capped at 10 s (`AbortSignal.timeout(10_000)`).
- **Failure:** if the repo-list API fails, or zero apps are found, the build exits 1 and nothing deploys. A per-app site or release failure is never fatal.
- **Page:** light and dark through `prefers-color-scheme`; 16px side gutter; no horizontal scroll at 375px; no JavaScript; fonts from Google Fonts only.
- **Brand:** the page calls itself **Practical Magic**, and says once that *magia practica* is Latin for practical magic. Footer: `© <year> Magia Practica · Practical Magic` (a draft for the user to react to).
- **Homebrew line:** leave it out until the tap merge ships. That's a separate project.

## Review Focus

1. **HTML entities and non-ASCII in meta tags** (`Vair&euml;`, `&amp;`, `&#39;`, a literal `ë`). The card should show the decoded text, and re-escape it on output so no markup or script gets through. → Task 1 and Task 4 tests.
2. **Relative image URLs** (`og:image="img/list-light.jpg"`, `href="/favicon.png"`). Resolve them against the site URL with `new URL(...)`. → Task 2 test.
3. **One app site down or slow** (404, timeout, an HTML error page). That app still gets a card from repo data, and the other cards are unaffected. → Task 5 test.
4. **The repo-list API fails or returns nothing.** The build exits non-zero and doesn't write `dist/index.html`. → Task 5 test.
5. **Attribute order and quoting vary** (`content` before `property`, single quotes, extra attributes, uppercase tag names). Tags are still found. → Task 1 test.

---

### Task 1: Scaffold and meta parsing

**Files:**
- Create: `package.json` (`"type":"module"`, `"scripts":{"test":"node --test tests/","build":"node scripts/build.mjs"}`, `"engines":{"node":">=22"}`)
- Create: `scripts/config.mjs`, `scripts/meta.mjs`, `.gitignore` (`dist/`, `node_modules/`), `README.md` (what the repo is, the app rule, how to run it)
- Create: `docs/superpowers/specs/2026-12-13-practical-magic-hub-design.md` and `docs/superpowers/plans/2026-12-13-practical-magic-hub-plan.md`, copied from the scratchpad
- Test: `tests/meta.test.mjs`, `tests/fixtures/sites/{nag,vaire,rollcall,quirky}.html`

**Interfaces:**
- Produces: `config.mjs` exports `SITE_BASE`, `ORG = "magia-practica"`, `HUB_REPO = "magia-practica.github.io"`, `TIMEOUT_MS = 10_000`, `PLATFORM_TOPICS = ["macos","windows","linux"]`.
- Produces: `parseMeta(html: string) -> { applicationName, ogTitle, title, ogDescription, description, ogImage, appleTouchIcon, icon }`. Each value is a decoded, trimmed string or `null`.

- [ ] **Step 1: Set up `git init` and the fixtures.** The `nag`, `vaire` and `rollcall` fixtures are the live `<head>` of each site, saved with `curl -s https://magia-practica.github.io/<app>/ > tests/fixtures/sites/<app>.html`. `quirky.html` is hand-written: `<META CONTENT='Tiny &amp; Sharp' PROPERTY='og:title'>`, `<meta content="Caf&eacute; app" name="description" data-x>` and `<link href="/favicon.png" rel="icon">`.
- [ ] **Step 2: Write the failing tests.**

```js
test("nag: reads og tags", () => {
  const m = parseMeta(read("nag"));
  assert.equal(m.ogTitle, "Nag: notifications that stay on screen");
  assert.match(m.ogDescription, /^Type a reminder, press Return/);
  assert.equal(m.ogImage, "https://magia-practica.github.io/nag/icon.png");
});
test("vaire: no og:title, title is 'What is Vairë'", () => {
  const m = parseMeta(read("vaire"));
  assert.equal(m.ogTitle, null);
  assert.equal(m.title, "What is Vairë");
});
test("quirky: attr order, quotes, case and entities", () => {
  const m = parseMeta(read("quirky"));
  assert.equal(m.ogTitle, "Tiny & Sharp");
  assert.equal(m.description, "Café app");
  assert.equal(m.icon, "/favicon.png");
});
test("empty html -> all null", () => {
  assert.ok(Object.values(parseMeta("")).every(v => v === null));
});
```

- [ ] **Step 3: Run `npm test`.** Expected: FAIL, because `parseMeta` isn't defined.
- [ ] **Step 4: Implement `parseMeta` in `scripts/meta.mjs`.** Use case-insensitive regexes over `<meta …>`, `<link …>` and `<title>…</title>` tags, then parse each tag's attributes separately so their order doesn't matter. Decode `&amp; &lt; &gt; &quot; &#39; &#NNN; &#xHH;` and named Latin-1 entities (the `&eacute;`/`&euml;` set). `rel` matching: `apple-touch-icon` → `appleTouchIcon`; a `rel` whose space-separated list contains `icon` → `icon`.
- [ ] **Step 5: Run `npm test`.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: scaffold hub and parse site meta`.

### Task 2: Resolve an app's card data

**Files:**
- Create: `scripts/resolve.mjs`
- Test: `tests/resolve.test.mjs`

**Interfaces:**
- Consumes: `parseMeta` and the `config.mjs` exports.
- Produces: the `App` type: `{ repo: string, name: string, pitch: string, image: string|null, monogram: {letter: string, hue: number}, siteUrl: string, repoUrl: string, releasesUrl: string|null, version: string|null, releasedAt: string|null, platforms: string[] }`.
- Produces: `async resolveApp(repo, html: string|null, release: object|null, {fetch}) -> App`. `repo` is the GitHub repo-list object; `html` is `null` when the site fetch failed. `fetch` is only used for the `icon.png` HEAD probe.
- Produces: `monogramHue(name: string) -> integer 0..359`. Deterministic: an FNV-1a hash of the name, mod 360.

- [ ] **Step 1: Write the failing tests.** Use a stub `fetch` that returns `{ok:false}` unless a test overrides it.
  - `name prefers application-name`: `<meta name="application-name" content="Vairë">` plus `<title>What is Vairë</title>` → `"Vairë"`.
  - `name takes og:title before colon`: nag fixture → `"Nag"`.
  - `name falls back to repo`: `html=null`, `repo.name="rollcall"` → `"Rollcall"`.
  - `pitch chain`: `html=null`, `repo.description="See devices"` → `"See devices"`.
  - `relative og:image resolves`: rollcall-style `og:image="img/list-light.jpg"`, siteUrl `https://magia-practica.github.io/rollcall/` → `"https://magia-practica.github.io/rollcall/img/list-light.jpg"`.
  - `icon.png probe`: no image meta, stub `fetch` returns `{ok:true}` for `…/timber/icon.png` (method `HEAD`) → `image` is that URL.
  - `no image -> monogram`: `image === null`, `monogram.letter === "S"` for Shade, and `monogramHue("Shade") === monogramHue("Shade")`.
  - `siteUrl`: an empty `homepage` → `${SITE_BASE}/shade/`; `homepage` without a trailing slash → gets `/`.
  - `release fields`: `{tag_name:"v1.0.2", published_at:"2026-12-13T22:58:30Z", html_url}` → `version "v1.0.2"`, `releasedAt` the same ISO string, and `releasesUrl` = `${repo.html_url}/releases`. With `release=null`, all three are `null`.
  - `platforms`: topics `["linux","rust","macos"]` → `["macos","linux"]`.
- [ ] **Step 2: Run `npm test`.** Expected: the new tests FAIL.
- [ ] **Step 3: Implement `resolveApp` and `monogramHue`** following the chains in Global Constraints. Resolve every image URL with `new URL(value, siteUrl).href`. A HEAD probe that throws counts as a miss.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: resolve app card data with fallbacks`.

### Task 3: Discover apps from the GitHub API

**Files:**
- Create: `scripts/discover.mjs`
- Test: `tests/discover.test.mjs`, `tests/fixtures/repos-page1.json` (a trimmed real `gh api orgs/magia-practica/repos` response covering all 9 public repos)

**Interfaces:**
- Consumes: `ORG`, `HUB_REPO`.
- Produces: `isApp(repo) -> boolean`, `async listOrgRepos({fetch, token}) -> object[]`, `sortApps(apps: App[]) -> App[]` (returns a new array).

- [ ] **Step 1: Write the failing tests.**
  - `isApp filters`: from the fixture → exactly `["nag","rollcall","shade","timber","vaire"]`, sorted. That excludes `homebrew-tap`, `homebrew-rollcall` and `nodimargo-release`. An archived Pages repo is excluded, and so is a repo named `magia-practica.github.io`.
  - `listOrgRepos paginates`: a stub fetch serves page 1 with `Link: <...&page=2>; rel="next"` and then page 2 without it → the pages are concatenated. It asserts the URL contains `type=public&per_page=100`, and that the `Authorization: Bearer <token>` header is sent when a token is given.
  - `listOrgRepos throws on non-2xx`: a stub returns 500 → rejects with an error that contains `500`.
  - `sortApps`: release dates 2026-12-01, 2026-12-13 and none ×2 (names "Zed" and "Alpha") → order is 12-13, 12-01, Alpha, Zed.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** using `https://api.github.com/orgs/${ORG}/repos?type=public&per_page=100`. Follow `rel="next"` from the `Link` header. Send `Accept: application/vnd.github+json` and `AbortSignal.timeout(TIMEOUT_MS)`.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: discover public Pages repos`.

### Task 4: Template and renderer

**Files:**
- Create: `site/template.html`, `scripts/render.mjs`
- Test: `tests/render.test.mjs`

**Interfaces:**
- Consumes: `App`.
- Produces: `renderPage(apps: App[], template: string, {now: Date}) -> string`. It replaces the `<!--APPS-->` and `<!--YEAR-->` markers in the template.
- Produces: `escapeHtml(s: string) -> string`, which escapes `& < > " '`.

- [ ] **Step 1: Write the failing tests.**
  - `renders one card per app`: two apps → two `<article class="app"` matches, in input order.
  - `escapes text`: `name:'<script>x</script>'`, `pitch:'A & "B"'` → the output has no `<script>x` and does contain `A &amp; &quot;B&quot;`.
  - `image vs monogram`: an `image` URL → `<img` with `alt=""`, `width`/`height` and `loading="lazy"`. With `image:null` → a `.monogram` element showing the letter and `style="--h:<hue>"`.
  - `version line`: `version "v1.0.2"`, `releasedAt "2026-12-13T22:58:30Z"` → contains `v1.0.2` and `Dec 13, 2026` (formatted in UTC). With `version:null`, no `.version` element.
  - `links`: the card link is `href="<siteUrl>"`; the repo link uses `releasesUrl ?? repoUrl`.
  - `no platforms -> no list`; `["macos","linux"]` → `macOS · Linux`.
  - `year`: `now = new Date("2026-12-13")` → the footer contains `© 2026 Magia Practica · Practical Magic`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Write `site/template.html`.** It holds: a header wordmark "Practical Magic" and a GitHub link to `https://github.com/magia-practica`; a hero with h1 "Practical Magic." and two lines of draft copy:
  - "Small, well-made tools that do one thing and get out of your way."
  - "*Magia practica* is Latin for practical magic: software that feels like a little trick and is built to work every day."

  After the hero: `<section class="apps"><!--APPS--></section>`, then the footer. Give it its own identity, not any app's fonts (not Bricolage, Fraunces, Spectral or Figtree). Define colour tokens on `:root` with `light-dark()`. The grid is `repeat(auto-fill, minmax(min(100%, 300px), 1fr))`. Include `<meta name="description">`, `og:title`, `og:description` and a canonical link `${SITE_BASE}/`. The canonical URL is substituted through a `<!--BASE-->` marker, so the template doesn't hardcode the host.
- [ ] **Step 4: Implement `renderPage` and `escapeHtml`.** A card is the whole `<article class="app">`, containing: image or monogram, `h2` name, `p` pitch, platforms, version line, "Visit site →" and "Releases" links.
- [ ] **Step 5: Run `npm test`.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: Practical Magic template and renderer`.

### Task 5: Build orchestrator

**Files:**
- Create: `scripts/build.mjs`
- Test: `tests/build.test.mjs`

**Interfaces:**
- Consumes: `listOrgRepos`, `isApp`, `resolveApp`, `sortApps`, `renderPage`.
- Produces: `async build({fetch, token, outDir, templatePath, now}) -> {apps: App[]}`. It writes `${outDir}/index.html` and `${outDir}/.nojekyll`, and throws on a fatal error.
- Produces: the CLI. `node scripts/build.mjs` calls `build({fetch: globalThis.fetch, token: process.env.GITHUB_TOKEN, outDir:"dist", templatePath:"site/template.html", now:new Date()})`, logs one line per app (`name  version  image|monogram`), and runs `process.exit(1)` on throw.

- [ ] **Step 1: Write the failing tests.** Each uses a stub fetch routed by URL, and `outDir` is a `fs.mkdtemp` directory.
  - `happy path`: the repos fixture, site HTML for all 5 apps and releases → `index.html` has 5 `<article class="app"`, and `.nojekyll` exists.
  - `one site down`: the shade site rejects with `AbortError` → the build still succeeds; the Shade card uses the repo name "Shade" and a monogram.
  - `release 404`: `GET …/vaire/releases/latest` returns 404 → the card has no version, and the build succeeds.
  - `api failure is fatal`: the repo list returns 503 → `build` rejects, and `index.html` doesn't exist in `outDir`.
  - `zero apps is fatal`: the repo list returns only the homebrew repos → rejects with `/no apps/i`, and no `index.html` is written.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `build`.** For each app, fetch the site HTML and `GET /repos/${ORG}/${name}/releases/latest` with `Promise.allSettled`. A failure becomes `null`, and so does a non-2xx response or a non-HTML content type for the site. Write `index.html` only after every card has been rendered.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Live smoke run:** `GITHUB_TOKEN=$(gh auth token) npm run build`. Expected: 5 lines, for Nag, Timber, Shade, Vairë and Roll Call. Vairë shows "What is Vairë" until Task 7 ships, which is expected for now. Open `dist/index.html` and check it at 375px and 1280px, in light and in dark.
- [ ] **Step 6: Commit** `feat: build orchestrator with per-app fault tolerance`.

### Task 6: Workflow, repo creation and first deploy

**Files:**
- Create: `.github/workflows/pages.yml`

**Interfaces:**
- Consumes: the `npm run build` CLI.

- [ ] **Step 1: Write `pages.yml`.**
  - Triggers: `schedule: cron "17 6 * * *"`, `workflow_dispatch`, `push: branches [main]`, and `repository_dispatch: types [app-updated]`.
  - `permissions: contents: read, pages: write, id-token: write, actions: write`.
  - `concurrency: group: pages, cancel-in-progress: false`.
  - Steps: `actions/checkout@v7`, `actions/setup-node` (node 22), `npm test`, `npm run build` (env `GITHUB_TOKEN: ${{ github.token }}`), `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5` (`path: dist`), `actions/deploy-pages@v5`. The action versions match the app repos.
  - Keep-alive: a final step `gh api -X PUT repos/${{ github.repository }}/actions/workflows/pages.yml/enable` with `GH_TOKEN: ${{ github.token }}`. If it fails, the job fails.
- [ ] **Step 2: Confirm with the user** before creating the public repo `magia-practica/magia-practica.github.io`.
- [ ] **Step 3: Create the repo and turn on Pages.**
  - `gh repo create magia-practica/magia-practica.github.io --public --source . --push --description "Practical Magic: everything Magia Practica makes." --homepage https://magia-practica.github.io/`
  - Then `gh api -X POST repos/magia-practica/magia-practica.github.io/pages -f build_type=workflow`.
- [ ] **Step 4: Verify the deploy.** `gh run watch` on the push-triggered run → success. Then run `curl -s https://magia-practica.github.io/ | grep -c '<article class="app"'` → `5`. `curl -sI https://magia-practica.github.io/nag/` → 200, which shows the app sites are unaffected.
- [ ] **Step 5: Verify the schedule paths.** `gh workflow run pages.yml` → success. `gh api repos/magia-practica/magia-practica.github.io/dispatches -f event_type=app-updated` → a run starts and succeeds.

### Task 7: Name tag on Vairë's site

**Files:**
- Modify: `magia-practica/vaire` → `site/index.html`, adding `<meta name="application-name" content="Vairë">` in `<head>`. Do this on a branch, as a PR.

- [ ] **Step 1: Make the change** on branch `hub/application-name` in a fresh clone of `magia-practica/vaire`. Open a PR with a one-line rationale: the Practical Magic hub reads this tag.
- [ ] **Step 2: After the user merges it**, verify: once vaire's Pages deploy finishes, `gh workflow run pages.yml -R magia-practica/magia-practica.github.io`, then `curl -s https://magia-practica.github.io/ | grep -c '>Vairë</h2>'` → `1`.

---

**Follow-ups (not in this plan):** merge `homebrew-rollcall` into `homebrew-tap` and then add the `brew tap magia-practica/tap` line to the hub; send `repository_dispatch` from each app's `pages.yml`, which needs a cross-repo token; add `og:image` and icons to Timber, Shade and Vairë; give NodiMargo a site, after which it appears automatically.
