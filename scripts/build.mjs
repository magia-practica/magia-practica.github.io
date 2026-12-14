// Builds dist/: discover apps, gather each one's site and latest release, render.
// Any single app failing degrades to repo data; only discovery failing stops the build,
// and then nothing is written, so the last good deploy stays live.
import { mkdir, readFile, writeFile, readdir, copyFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ORG, TIMEOUT_MS } from "./config.mjs";
import { listOrgRepos, isApp, sortApps, githubHeaders } from "./discover.mjs";
import { resolveApp, siteUrlFor } from "./resolve.mjs";
import { renderPage } from "./render.mjs";
import { attachMedia } from "./media.mjs";

async function siteHtml(fetch, url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "follow" });
    if (!res.ok || !/text\/html/i.test(res.headers.get("content-type") ?? "")) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function latestRelease(fetch, token, name) {
  try {
    const res = await fetch(`https://api.github.com/repos/${ORG}/${name}/releases/latest`, {
      headers: githubHeaders(token), signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function build({ fetch, token, outDir, templatePath, now }) {
  const repos = (await listOrgRepos({ fetch, token })).filter(isApp);
  if (repos.length === 0) throw new Error("Found no apps (public repos with a Pages site); refusing to publish an empty hub.");

  const apps = sortApps(await Promise.all(repos.map(async (repo) => {
    const [html, release] = await Promise.all([siteHtml(fetch, siteUrlFor(repo)), latestRelease(fetch, token, repo.name)]);
    return resolveApp(repo, html, release, { fetch });
  })));

  const template = await readFile(templatePath, "utf8");
  const page = renderPage(apps.map((a) => attachMedia(a, undefined)), template, { now });

  // Everything rendered: only now touch the output directory.
  await mkdir(outDir, { recursive: true });
  const siteDir = dirname(templatePath);
  for (const entry of await readdir(siteDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name !== "template.html") await copyFile(join(siteDir, entry.name), join(outDir, entry.name));
  }
  await writeFile(join(outDir, ".nojekyll"), "");
  await writeFile(join(outDir, "index.html"), page);
  return { apps };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  try {
    const { apps } = await build({
      fetch: globalThis.fetch,
      token: process.env.GITHUB_TOKEN,
      outDir: join(root, "dist"),
      templatePath: join(root, "site/template.html"),
      now: new Date(),
    });
    for (const a of apps) console.log(`${a.name.padEnd(14)} ${(a.version ?? "-").padEnd(9)} ${a.image ? "image" : "monogram"}`);
    console.log(`Built dist/index.html with ${apps.length} apps.`);
  } catch (err) {
    console.error(`Build failed: ${err.message}`);
    process.exit(1);
  }
}
