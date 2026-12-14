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

The version and date come from the repo's latest GitHub release. Platforms come from the repo topics
`macos`, `windows` and `linux`.

## Running it

Requires Node 22. There are no dependencies.

```sh
npm test
GITHUB_TOKEN=$(gh auth token) npm run build   # writes dist/index.html
```

The host lives in `scripts/config.mjs` (`SITE_BASE`).
