# Practical Magic hub v2: cinema hero and bento grid

Date: 2026-12-13
Status: approved 2026-12-13
Builds on: `2026-12-13-practical-magic-hub-design.md` (v1, live)

## Intent

v1 works, but the user called it "uninspired": a headline and a grid of plain
cards. The hub should **show** what each app does, make it obvious which apps
are free and which cost money, and give every app a clear next step.

The user's direction:

- a hero that rotates between the apps;
- where possible, each app's own hero brought in to demonstrate the app;
- more images;
- action callouts;
- free and paid apps told apart.

## Decisions made with the user

1. **Each app site declares hub data in hidden `<meta>` tags.** These cover
   price, actions and hero. The other option, guessing price from page text and
   screenshotting blindly, was rejected because a wrong price on a selling page
   is worse than none. An untagged app still appears, with a plainer slide and
   tile.
2. **Hero media is recorded during the build.** A headless browser opens each
   site, records a few seconds of the tagged hero element as a looping video,
   and takes a still of it. This way the Nag, Timber and Shade animations
   actually move. A tag may instead point straight at an image or video file.
3. **Layout: cinema hero (mockup B).**
   - A dark stage with "✦ Practical *Magic*" across the top.
   - One wide frame plays the current app's demo.
   - Underneath: app name, price badge, one-line headline, primary and
     secondary buttons.
   - A progress rail of app names below that.
   - It advances every 6 s, hovering pauses it, and clicking a name jumps to
     that app.
4. **Below the hero: bento grid (mockup B).**
   - The two most recent releases get large tiles; the rest get smaller ones.
   - Each tile has a picture, icon, name, price badge, pitch, buttons and
     platforms.
   - A "Get everything with Homebrew" band ends the section. It ships hidden
     and is switched on after the tap merge.

The mockups are in `.superpowers/brainstorm/7612-1797223852/content/`
(`hero-layouts-v2.html`, option B; `below-hero.html`, option B). They're
git-ignored, local reference only.

## Goals

- The hero rotates through every app, showing real, moving demos where a site
  tags a hero element.
- Every slide and tile shows a price badge (free or paid styling), primary
  action and secondary action. Tiles also show platforms, the version and
  release date (as in v1), and the `brew` command when tagged. The hero caption
  leaves out platforms, version and `brew` to stay short. *(Claude's call.)*
- More imagery: every tile has a picture, using the fallback chain below.
- Discovery stays automatic, as in v1: public repo with a Pages site → listed.
- The tags are documented in the hub README, so adding an app means adding
  about six tags to its site.

## Non-goals

- Changing the individual app sites beyond adding tags.
- Checkout or licensing on the hub. Buy buttons link to each app's own Polar
  checkout or site.
- Merging the Homebrew taps (separate project; the band ships hidden).

## Anti-goals

- A wrong or invented price. With no `pm:price` tag, show no price badge at
  all.
- A page that's blank or broken without JavaScript. The rotation is an
  enhancement. Without JS the first slide shows, and the rail names link to the
  tiles below.
- A hub deploy that fails because one site's recording failed.
- Motion that can't be stopped. The hero needs a visible pause control (WCAG
  2.2.2), and with `prefers-reduced-motion` it doesn't auto-advance and shows
  stills instead of videos.
- A page so heavy it loads slowly on a phone. Videos are short, small, muted,
  and only the current slide's video plays. The others use `preload="none"`.

## The tags

All tags are optional, use the `pm:` prefix, and go in the site's `<head>`.
Values are plain text, except where an action is written as `Label | URL`.

| Tag | Example (Shade) | Used for | Fallback |
|---|---|---|---|
| `pm:price` | `14-day trial · $5 once` | Badge text | No badge |
| `pm:pricing` | `trial` (one of `free`, `open-source`, `trial`, `paid`) | Badge colour: green for free/open-source, accent for trial/paid | `free` styling if `pm:price` starts with "Free", else paid |
| `pm:headline` | `Roll any window up into its title bar.` | Hero caption line | The site's first `<h1>` text, else the pitch |
| `pm:action` | `Download free trial \| https://github.com/magia-practica/shade/releases/latest` | Primary button | `Visit site \| <siteUrl>` |
| `pm:action-2` | `Buy for $5 \| https://buy.polar.sh/…` | Secondary button | `Releases \| <releasesUrl>`, else none |
| `pm:brew` | `brew install --cask magia-practica/tap/shade` | Copyable command | None |
| `pm:platforms` | `macos` (space-separated: `macos windows linux`) | Platform line | Repo topics (v1 behaviour), else none |
| `pm:accent` | `#b9560f` | Slide glow, buttons, badge tint | Monogram hue colour (v1) |
| `pm:hero` | `.stage`, or `img/list-light.jpg` | What to record or show | See the media chain |

`pm:hero` is treated as a **URL** if it ends in `.png`, `.jpg`, `.jpeg`,
`.webp`, `.gif`, `.mp4` or `.webm`, or contains `/`. Otherwise it's a **CSS
selector**.

Draft tags for today's five sites (the user confirms them in the PRs):

| App | price · pricing | action | action-2 | hero |
|---|---|---|---|---|
| Nag | `Free` · free | Download free → the site's download link | Visit site | `.stage` |
| Timber | `10 timers free · then one-time license` · trial | Download free | Buy a license → Polar | `.stage` |
| Shade | `14-day trial · $5 once` · trial | Download free trial | Buy for $5 → Polar | `.stage` |
| Vairë | `Free · open source` · open-source | Download | Visit site | `.flow` |
| Roll Call | `Free` · free | Download → releases | Visit site | `img/list-light.jpg` |

Timber's amount isn't published on its site or README. The drafted tag leaves
it out, and the user can add it in the Timber tags PR.

## Media chain (per app)

*(Step 2's video recording is superseded by `2026-12-13-practical-magic-hub-html-heroes-design.md`:
a selector hero is now shown live from a script-free copy of the site's page.)*

0. No `pm:hero` tag → go straight to step 3, so every discovered app gets a
   real picture on day one with no work. *(Claude's call.)*
1. `pm:hero` is a URL → use it. A video gets an `<img>` poster from step 4 or a
   still.
2. `pm:hero` is a selector:
   - record that element for 6 s at 1280×800 CSS px, device scale 2;
   - convert it to an H.264 MP4 (muted, about 960 px wide, under ~1.5 MB) plus
     a WebP poster from the first frame;
   - files go to `dist/media/<repo>.mp4` and `dist/media/<repo>.webp`.
3. The recording fails, or the selector matches nothing → take a still
   screenshot of the top 1280×800 of the site.
4. That fails too → `og:image` → the v1 icon chain, shown centred on an
   accent-coloured glow.
5. Nothing at all → the monogram on the glow.

Recording is done by a separate step, `scripts/capture.mjs`, using Playwright
(Chromium) and `ffmpeg`. Both are available on `ubuntu-latest`; Playwright is
installed in CI with `npx playwright install --with-deps chromium`. The step
writes `dist/media/manifest.json`, mapping each repo to
`{ video?, poster?, still?, error? }`. `build.mjs` reads that manifest. A missing
manifest means no recorded media, and the build still succeeds.

Recording settings: light colour scheme, reduced motion off, and the page
settled for 500 ms before recording. Each site is capped at 20 s in total; past
that the app falls back to the next step in the chain.

## Page structure

1. **Top bar:** ✦ Practical Magic wordmark and GitHub link.
2. **Cinema hero:** dark stage, one slide per app (same order as the grid).
   - Stage: the video (current slide autoplays, muted, `playsinline`, `loop`)
     or the image. A radial glow in the app's accent colour fills behind it.
   - Caption: name, price badge, headline, primary and secondary buttons.
   - Rail: app names with a 6 s progress bar, plus a pause/play button.
   - Without JS: only the first slide shows, and the rail entries are anchor
     links to the tiles.
3. **Intro line:** "Small, well-made tools that do one thing and get out of
   your way." plus the *Magia practica* is Latin for practical magic line. This
   is v1's copy, moved below the hero.
4. **Bento grid** ("Everything we make"). Large tiles for the first two in the
   order (newest release), smaller tiles for the rest.
   - Each tile: picture (poster or still, never autoplaying video), icon,
     name, price badge, pitch, buttons, `brew` line with a copy button (JS;
     without JS the text is still selectable), platforms, and the version line
     (`v1.0.2 · Dec 13, 2026`, as in v1).
   - Tile picture and name link to the site.
5. **Homebrew band:** rendered only when `SHOW_TAP_BAND` in `config.mjs` is
   `true`. It ships `false`.
6. **Footer:** as in v1.

The page is dark-first, because the cinema look is the brand moment. The bento
section and footer also follow `prefers-color-scheme`: the cinema hero stays
dark in both modes, while the tiles and page background go light in light mode.
The palette and type carry over from v1 (Instrument Serif and Geist; violet and
gold accents).

## Constraints

- Discovery, the name and pitch chains, sorting and failure semantics are
  unchanged from v1. Any v1 test that still applies keeps passing.
- Every tag value is escaped on output. Action URLs and `pm:hero` URLs must
  resolve to http(s), via v1's `absolute()`; anything else is dropped.
  `pm:accent` must match `^#[0-9a-fA-F]{6}$`, or it's ignored.
- JavaScript is one small inline script: rotation, pause, copy. No framework,
  no third-party script.
- The hub's total page weight in light mode on first load, without videos, is
  under 1.5 MB. Videos load lazily, apart from the first slide's.
- Build time in CI stays under about 4 minutes.

## Approaches considered

- **Tags vs guessing price and actions:** tags chosen (see Decision 1).
- **Recording in the build (chosen)** vs each site supplying a file vs
  embedding live sites in iframes. Recording is the only option that shows the
  animations with no per-app asset work. Iframes would load five full sites,
  crop badly on phones, and hurt accessibility and SEO.
- **Hero layout:** spotlight split (A) and brand-first card (C) were rejected
  in favour of cinema (B).
- **Below the hero:** feature rows (A) were rejected in favour of the bento
  grid (B), which is denser and scales to more apps.

## Builder's call

- How the recorded clip is cropped to the element: Playwright's `recordVideo`
  plus an `ffmpeg` crop to the element's bounding box, or element screenshots
  stitched into frames. Either is fine within the size limits.
- Exact tile sizes and breakpoints, as long as there's no horizontal scroll at
  375 px.
- How the tag-reading code is split between `meta.mjs` and `resolve.mjs`.

## Order of work *(Claude's call)*

1. Hub code: tags, capture, cinema hero and bento. This is tested and built
   locally against fixture sites that carry the tags.
2. One tags PR per app site, opened in the repo that serves the site, all of
   them under `site/` except Roll Call's `docs/`:
   - `magia-practica/nag`
   - `magia-practica/timber`
   - `magia-practica/shade`
   - `magia-practica/vaire`
   - `magia-practica/rollcall`
3. The hub v2 deploy is pushed after the user merges the tag PRs. Without the
   tags it would ship looking only slightly better than v1. Before release, a
   local build against the live sites must show a price badge and a recording
   or still for all five apps.

## Open

- Timber's license amount: optional, added in its tags PR if wanted.
