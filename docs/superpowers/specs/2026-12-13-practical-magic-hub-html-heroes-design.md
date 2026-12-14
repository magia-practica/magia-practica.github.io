# Practical Magic hub: live HTML heroes instead of recorded video

Amends `2026-12-13-practical-magic-hub-v2-design.md` (the "Media chain" and the cinema stage). Everything
not named here stays as v2 says.

## Why

The cinema hero shows each app's own hero, recorded in the build as a 6-second, 960 px H.264 loop.
The owner finds the recordings poor: soft (Playwright records at 1× CSS pixels), compressed, and
with a visible loop seam. Every tagged hero today (Shade, Timber and Nag `.stage`, Vaire `.flow`) is
pure HTML and CSS; none needs JavaScript. So the hub can show the real thing: the app's own markup
and styles, animating live and sharp at any size.

## Goals

- Each app's `pm:hero` selector is shown on the cinema stage as live HTML/CSS, taken from that app's
  site at build time.
- No change to any app repo. New apps keep working through the same `pm:hero` tag.
- Keep v2's guarantees: a visible pause control that really stops motion (WCAG 2.2.2); with
  `prefers-reduced-motion` nothing animates; only the current slide runs; page weight stays low.

## Non-goals

- Changing the bento tiles: they keep a still picture (poster or still), never live motion.
- Changing `pm:hero` URL heroes (images or video files named by the app): unchanged.
- Restyling the hub.

## Anti-goals (failure even if it "works")

- App markup able to run script or restyle the hub. App HTML is now embedded, so it must be
  isolated from the hub page.
- A hero that keeps animating when paused, off-slide, or under reduced motion.
- Loading every app's full site on the hub page.

## Approaches considered

1. **Build-time copy (chosen by the owner).** The build saves a small standalone page per app:
   the site's own `<head>` styles plus only the hero element, everything else removed. The hub
   shows it in a sandboxed `<iframe>` scaled to the stage. No app-repo changes, sharp, current
   daily. Risk: a hero whose styles depend on removed parts of its page renders off; checked per app.
2. **Live frame of each app's real page**, hiding all but the hero on the client. Always current,
   but loads five full sites and breaks when a site changes layout. Rejected.
3. **A `hero.html` in each app repo.** Cleanest output, but five repos to edit and keep in step with
   their main pages. Rejected.

## Design

### Capture (`scripts/capture.mjs`)

For a selector hero, instead of recording video, the build writes `dist/media/<repo>-hero.html`:

1. Open the site as today (1280×800, light colour scheme, reduced motion off, 500 ms settle).
2. Find the element; read its bounding box (W×H, CSS px). No element or no visible area → error,
   falls down the chain as today.
3. In the page, build the snapshot document:
   - `<head>`: the site's own `<style>` and stylesheet `<link>` elements (fonts included), a
     `<base href="<siteUrl>">` so relative URLs resolve, `<meta name="color-scheme" content="light">`
     (recordings were light; the stage look stays the same), and **no `<script>`** of any kind.
   - `<body>`: **the page's layout is kept intact**, so the hero lands at exactly the box it had
     at capture. Every element that is neither the hero, inside it, nor one of its ancestors gets
     `visibility:hidden` (not removed), so sibling and position selectors (`+`, `~`, `:nth-child`,
     `:has()`) and the grid/flex sizing around the hero behave exactly as on the live page.
     *(Claude's call, from the builder check.)* Elements that start entirely below the 800 px fold
     may be removed to save weight, since they can't affect anything above them; `<img>`/`<video>`
     sources in hidden elements are dropped (keeping their `width`/`height` attributes and
     computed size) so hidden media isn't downloaded. Builder's call on the details; the
     requirement is that the hero renders pixel-identical to the poster's frame and nothing else
     is visible.
   - `html,body` keep their own background, with `overflow:hidden`.
   - Inline event-handler attributes (`on*`) and `javascript:` URLs are stripped.
   - A hub-owned style block: `html.pm-paused *,html.pm-paused *::before,html.pm-paused *::after
     {animation-play-state:paused!important;transition:none!important}`, plus under
     `@media (prefers-reduced-motion:reduce)` the same rule unconditionally.
4. Still save `media/<repo>.jpg` (the element screenshot, device scale 2) as poster: the tiles,
   the no-iframe fallback, and reduced-motion first paint use it.
5. Manifest entry becomes `{ html, box: {x, y, width, height}, poster, still }` (or `{ still, error }`),
   where `box` is the hero's CSS-pixel box in the 1280×800 viewport.
   Video recording and the `ffmpeg` dependency are removed.

### Media chain (replaces v2 step 2)

`pm:hero` selector → `html` + poster → still screenshot → `app.image` → monogram, as before.
`attachMedia` gains `media.html` and `media.box`; `media.image` stays the poster so tiles are
unchanged.

### Stage (`scripts/render.mjs`, `site/template.html`)

- A slide with `media.html` renders a clipping window of the hero's W×H holding
  `<iframe src="media/<repo>-hero.html" sandbox="allow-same-origin" loading="lazy" (first slide
  eager) title="" aria-hidden="true" tabindex="-1" width="1280" height="800">`, shifted by
  `-box.x, -box.y` so exactly the hero shows, with the poster `<img>` behind it. **The frame is
  1280×800, the capture viewport**, so the site's media queries, `vw`/`vh` and `clamp()` resolve as
  they did at capture (Vaire's `.flow` collapses under 820 px and Nag's `.stage` changes shape under
  860 px; a W×H frame would break both). *(Claude's call, from the builder check.)* `sandbox`
  without `allow-scripts` means app markup can't run anything; `allow-same-origin` lets the hub's
  own script set the pause class on the frame's root.
- Scaling: the W×H window is scaled with a CSS transform to fit the stage (contain, centred), like
  `object-fit:contain` today. A small hub script (ResizeObserver) sets the scale; without JS the
  frame isn't shown and the poster shows.
- Look: the hero shows on its own page background (light), as the recordings did; the stage's
  rounded corners clip it as they clip the video today. *(Claude's call.)*
- Play state, in the existing slideshow script: the current slide's frame runs; every other frame
  gets `pm-paused`; the pause button and hover-pause freeze the current frame in place with
  `pm-paused`. *(Claude's call.)*
- Reduced motion: frames are never loaded; the poster shows, as v2's "stills instead of videos".
  The frame's own reduced-motion rule is a second guard. *(Claude's call.)*
- Fonts load from each site's own font links; the hub has no CSP that would block them.
- Non-current frames stay `loading="lazy"`, so they load as they come up.

### Security

App sites are in the same org but are still treated as untrusted input, as v2 treats their tags:
no script runs (sandbox, plus scripts and handlers stripped at build), the frame can't navigate the
hub (no `allow-top-navigation`), and its markup can't touch the hub's DOM or styles.

### Weight

Each hero page is the site's CSS plus one element: tens of KB, against ~1 MB per MP4 today. Fonts
load from each site's own font link.

## Testing

- Unit: the snapshot builder (given a fixture page and selector) keeps the hero, its ancestors and
  styles visible; hides every other element; drops `<script>`, `on*` attributes and `javascript:`
  URLs; adds `<base>` and the pause style.
- Integration (existing Playwright fixture server): a fixture with a CSS-animated hero, a sibling
  selector (`.a + .hero`) and a media query that changes the hero under 900 px produces
  `<repo>-hero.html`, poster and manifest `{html,box,poster}`. Loaded at 1280×800, the snapshot's
  hero has the same box as on the original page, the sibling and media-query styles still apply,
  the animation runs, and with `pm-paused` its animation-play-state is `paused`.
- Render: a slide with `media.html` emits the sandboxed iframe with no `allow-scripts`, plus poster;
  tiles still use the poster.
- Live check before merging: build against the five real sites and look at each slide (Shade,
  Timber, Nag, Vaire live; Rollcall still).

## Left to the builder

- Exactly how ancestors are neutralised, and how the snapshot is serialised (in-page DOM clone vs
  string assembly).
- The scale script's details, and whether the poster fades out once the frame loads.
- README and `pm:hero` table wording ("a CSS selector to show live").
