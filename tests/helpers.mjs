import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
export const site = (name) => readFileSync(here(`./fixtures/sites/${name}.html`), "utf8");
export const json = (name) => JSON.parse(readFileSync(here(`./fixtures/${name}.json`), "utf8"));
