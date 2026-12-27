import { access, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const source = resolve("site");
const output = resolve("dist");
const required = ["index.html", "app.js", "schema.js", "boot.js", "sw.js", "manifest.json", "icon.svg"];

for (const file of required) await access(resolve(source, file));

const manifest = JSON.parse(await readFile(resolve(source, "manifest.json"), "utf8"));
if (!manifest.name || !manifest.start_url) {
  throw new Error("PWA manifest is missing required name or start_url fields.");
}

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(source, output, { recursive: true });

// A unique worker build ID makes every published release install a fresh offline cache.
const buildId = process.env.GITHUB_SHA || `local-${Date.now()}`;
const workerPath = resolve(output, "sw.js");
const worker = (await readFile(workerPath, "utf8")).replace("__BUILD_ID__", buildId);
await writeFile(workerPath, worker);

console.log(`Tabsy PWA build complete: ${buildId}`);
console.log("Validated PWA entry point, service worker, manifest and icons.");
console.log("Cloudflare Worker static-assets output is dist/ (a copy of site/).");
