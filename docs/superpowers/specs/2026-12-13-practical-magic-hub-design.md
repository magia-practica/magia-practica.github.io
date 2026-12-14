# Practical Magic: org hub site — design

Date: 2026-12-13
Status: approved 2026-12-13

## Intent

Magia Practica ships several small apps, and each has its own marketing site at
`magia-practica.github.io/<app>/`. Nothing presents the org as a whole. This
site is the front door for everything Magia Practica does. It presents the org
as **Practical Magic** (the English meaning of *magia practica*) and sends
visitors on to each app's own site.

When a new public app with a Pages site appears, the hub picks it up with no
manual edit.

## Goals

- One page at `https://magia-practica.github.io/` (the org root, currently unused).
- Makes "Practical Magic" prominent: the brand, and what kind of software it makes.
- One card per app: name, one-line pitch, icon or image, latest version, a link
  to the app's site, and a link to the repo or releases.
- New apps appear automatically: a daily scheduled rebuild, plus on-demand runs.
- Static output: fast, works without JavaScript, readable by search engines.

## Non-goals

- Replacing or restyling the individual app sites. They stay as they are.
- Per-app detail pages on the hub. The app sites already cover the detail.
- Downloads, checkout or licensing on the hub.
- Merging `homebrew-rollcall` into `homebrew-tap`. That's a separate project,
  scheduled after this one.

## Anti-goals (failure even if it works)

- A list of apps someone has to edit by hand.
- A non-app (Homebrew taps, release-only repos) showing up as a product.
- An empty or broken page because one app site or the GitHub API was down
  during a build. A failed build must leave the last good site published.
- A JavaScript-only page that shows nothing to search engines or to visitors
  who block JavaScript.

## Approaches considered

1. **Scheduled static rebuild (chosen).** A GitHub Actions workflow in a new
   `magia-practica/magia-practica.github.io` repo discovers the apps, collects
   their metadata, renders static HTML and deploys it to Pages. It runs daily
   and on `workflow_dispatch`, and app repos can optionally trigger it with
   `repository_dispatch`. Trade-off: a new app can take up to a day to appear
   unless it triggers the rebuild.
2. *Loading the list in the browser:* rejected. It hits the GitHub API rate
   limit of 60 requests per hour per visitor, search engines see an empty page,
   and the browser can't reliably tell which repos have a Pages site.
3. *Hand-maintained list of apps:* rejected. It defeats automatic discovery.

## Decisions

- **What counts as an app (decided by the user):** a repo in `magia-practica`
  that is public and has a GitHub Pages site. In the repo-list API, that means
  `private == false && has_pages == true`. The org root repo itself is excluded.
  - Matches today: nag, timber, shade, vaire, rollcall.
  - Excluded today: homebrew-tap and homebrew-rollcall (no Pages site), and
    nodimargo-release until it gets a site.
- **Hosting:** a new public repo, `magia-practica/magia-practica.github.io`.
  Pages is deployed by a workflow, like the app repos (`configure-pages`,
  `upload-pages-artifact`, `deploy-pages`). The app sites keep their
  `/<app>/` paths; GitHub serves project sites under the org root, so the two
  don't collide.
- **Domain:** no custom domain for now. The host lives in one constant
  (`SITE_BASE`), so switching to a custom domain later is a one-line change.
- **Rebuild triggers:** `schedule` (daily), `workflow_dispatch`, a push to
  `main`, and `repository_dispatch` (type `app-updated`). The hub accepts the
  dispatch now. Wiring each app's `pages.yml` to send it is a follow-up,
  because it needs a cross-repo token. *(Claude's call.)*
- **Keep-alive:** GitHub turns off scheduled workflows in a repo with no
  activity for 60 days. The workflow re-enables itself through the Actions API
  (`PUT .../actions/workflows/<id>/enable`) on each run, and the run fails
  loudly if that call fails. *(Claude's call.)*
- **No opt-out:** the rule is strictly public plus Pages, as the user decided.
  NodiMargo will appear as soon as `nodimargo-release` gets a Pages site. If a
  docs or demo Pages repo ever turns up, an opt-out topic can be added then.
- **Repo setup:** Claude creates `magia-practica/magia-practica.github.io` with
  `gh` (the user has org-admin rights), sets Pages to build from Actions, and
  confirms with the user before creating it.

## Data per app (where it comes from)

| Field | Source, in order of preference |
|---|---|
| Name | `meta[name=application-name]`; else the text before the first `:` in `og:title`; else the same from `<title>`; else the repo name, title-cased |
| Pitch | `og:description`; else `meta[name=description]`; else the repo description |
| Image | `apple-touch-icon`; else `rel=icon`; else `og:image` (icons first: the tile is a 64px square and `og:image` is often a screenshot, as on Roll Call); else `<site>/icon.png` if it returns 200; else a monogram tile generated from the name |
| Site URL | The repo's `homepage`; else `https://magia-practica.github.io/<repo>/` |
| Version | The latest release's `tag_name` (no release: no version shown) |
| Released | The latest release's `published_at` |
| Platforms | Optional. Read from repo topics `macos`, `windows`, `linux`; hidden when none are set |
| Order | Most recent release first; repos with no release sort last, alphabetically |

Name check against today's sites: Nag, Timber, Shade and Roll Call resolve correctly. Vairë has no
`og:title` and its `<title>` is "What is Vairë", so **this project adds
`<meta name="application-name" content="Vairë">` to `vaire/site/index.html`**
(invisible on that site). *(Claude's call.)*

Today only Nag has an `icon.png` and only Nag and Roll Call set `og:image`, so
the monogram fallback will be visible at launch. Adding `og:image` and icons to
the app sites is a recommended follow-up, not part of this project.

## Robustness

- Every fetch (API and site HTML) has a timeout. A failed field falls back down
  the table above. A failed app site still gets a card built from repo data.
- If discovery returns zero apps, or the API call fails, the build fails and
  deploys nothing, so the last good site stays live.
- The build uses the workflow's `GITHUB_TOKEN`, which has read access to public
  org repos. No secrets are needed for the scheduled path.

## Look

The hub gets its own Practical Magic identity. It doesn't borrow any one app's
fonts or palette. Each app currently has its own (Bricolage, Fraunces, Spectral,
Figtree). Requirements:

- light and dark via `prefers-color-scheme`;
- works at phone width with a 16px gutter and no horizontal scroll;
- fonts self-hosted or from Google Fonts; no other third-party scripts.

Rough layout:

```
 PRACTICAL MAGIC                                  GitHub ↗
 ─────────────────────────────────────────────────────────
  Practical Magic.
  Small, sharp tools for your Mac and your network.   ← copy TBD
  Magia Practica is Latin for practical magic: ...

  ┌────────────┐ ┌────────────┐ ┌────────────┐
  │ [icon] Nag │ │ [icon]     │ │ [icon]     │
  │ pitch…     │ │ Timber …   │ │ Shade …    │
  │ v1.0.2 ·   │ │ v1.0.7 ·   │ │ v1.0.0 ·   │
  │ Visit site→│ │ Visit site→│ │ Visit site→│
  └────────────┘ └────────────┘ └────────────┘
  ┌────────────┐ ┌────────────┐
  │ Roll Call  │ │ Vairë      │
  └────────────┘ └────────────┘

 Install everything with Homebrew: brew tap magia-practica/tap
 ─────────────────────────────────────────────────────────
 © Magia Practica · Practical Magic
```

The Homebrew line points at `magia-practica/tap` only. It should go live once
the tap merge is done; until then it can be left out.

## Builder's call

- Generator language. Suggested: a small Node script (built-in `fetch`, no
  framework) or Python using only the standard library. It reads
  `template.html`, writes `dist/index.html` and copies static assets.
- Exact palette and type, within the constraints above.
- Exact cron time.
- How to extract the HTML meta tags. A tolerant regex or a tiny parser are
  both fine.
- Tests: discovery filtering and the metadata fallbacks run against fixtures.
  There's no network in tests.

## Open (to settle with the user)

- Hero copy and tagline for Practical Magic.
- Whether the footer names a person or only "Magia Practica".
