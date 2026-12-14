// Finds the org's apps: every public, non-archived repo with a GitHub Pages site.
import { ORG, HUB_REPO, TIMEOUT_MS } from "./config.mjs";

export const isApp = (repo) =>
  repo.private === false && repo.has_pages === true && repo.archived !== true && repo.name !== HUB_REPO;

export const githubHeaders = (token) => ({
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
});

const nextLink = (link) => /<([^>]+)>;\s*rel="next"/.exec(link ?? "")?.[1] ?? null;

export async function listOrgRepos({ fetch, token }) {
  const repos = [];
  let url = `https://api.github.com/orgs/${ORG}/repos?type=public&per_page=100`;
  while (url) {
    const res = await fetch(url, { headers: githubHeaders(token), signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`GitHub repo list failed: HTTP ${res.status} for ${url}`);
    repos.push(...(await res.json()));
    url = nextLink(res.headers.get("link"));
  }
  return repos;
}

export function sortApps(apps) {
  return [...apps].sort((a, b) => {
    if (a.releasedAt && b.releasedAt) return b.releasedAt.localeCompare(a.releasedAt);
    if (a.releasedAt) return -1;
    if (b.releasedAt) return 1;
    return a.name.localeCompare(b.name);
  });
}
