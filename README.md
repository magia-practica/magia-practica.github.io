# Practical Magic

The hub site for everything [Magia Practica](https://github.com/magia-practica) makes, published at
**https://magia-practica.github.io/**.

*Magia practica* is Latin for practical magic.

## How apps get listed

Nobody edits a list. A GitHub Actions workflow rebuilds the page every day (and on push, on demand,
or when an app repo sends a `repository_dispatch` of type `app-updated`). Each build lists every repo
in the org that is **public and has a GitHub Pages site**. Each app keeps its own site at
`magia-practica.github.io/<repo>/`; the hub only links to it.

For each app the card reads, from the app's live site:

- **name**: `<meta name="application-name">`, else the part of `og:title` or `<title>` before the first `:`
- **pitch**: `og:description`, else `<meta name="description">`, else the repo description
- **image**: `apple-touch-icon`, else `rel=icon`, else `og:image`, else `icon.png`, else a letter tile

## Tags an app site can add (all optional)

Put these in the site's `<head>`. An app without them still appears, with a
plainer slide and tile.

| Tag | Example | What it does |
|---|---|---|
| `pm:price` | `14-day trial · $5 once` | Price badge text. No tag means no badge. |
| `pm:pricing` | `free`, `open-source`, `trial` or `paid` | Badge colour (green for free/open-source) |
| `pm:headline` | `Roll any window up into its title bar.` | Hero caption (default: the site's first `<h1>`) |
| `pm:action` | `Download free trial \| https://…/releases/latest` | Primary button, written `Label \| URL` (default: Visit site) |
| `pm:action-2` | `Buy for $5 \| https://buy.polar.sh/…` | Secondary button (default: Releases) |
| `pm:brew` | `brew install --cask magia-practica/tap/shade` | Copyable install command on the tile |
| `pm:platforms` | `macos windows linux` | Platform line (default: repo topics) |
| `pm:accent` | `#b9560f` | The app's colour: glow, primary button, badge |
| `pm:hero` | `.stage`, or `img/screenshot.jpg` | A CSS selector to show live on the hub, or an image/video to show |

Without `pm:hero`, the build takes a screenshot of the top of the site.

**Live heroes.** For a selector, the build saves a copy of the site's page, with its own styles and
the hero's own markup, everything else hidden and every script removed, as `media/<repo>-hero.html`.
The hub shows it in a sandboxed frame (no scripts) at the page's 1280×800 size, clipped to the hero
and scaled to fit, so the hero animates exactly as on the site. So a hero must work with CSS alone.
Only the current slide's hero runs; pausing, hovering and reduced motion freeze it, and with reduced
motion or without JavaScript the hub shows a still of the hero instead.

The version and date come from the repo's latest GitHub release. Platforms come from the repo topics
`macos`, `windows` and `linux`.

## Running it

Requires Node 22. The only dependency is Playwright, used to
capture the app heroes.

```sh
npm ci && npm run capture:install            # Chromium for Playwright
npm test
GITHUB_TOKEN=$(gh auth token) npm run build   # writes dist/ (index.html + media/)
```

The host lives in `scripts/config.mjs` (`SITE_BASE`).
