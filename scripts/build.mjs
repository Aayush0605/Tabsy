import { access, cp, mkdir, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";

const source = resolve("site");
const output = resolve("dist");
const required = ["index.html", "app.js", "sw.js", "manifest.json", "icon.svg"];

for (const file of required) {
  await access(resolve(source, file));
}

const manifest = JSON.parse(await readFile(resolve(source, "manifest.json"), "utf8"));
if (!manifest.name || !manifest.start_url) {
  throw new Error("PWA manifest is missing required name or start_url fields.");
}

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(source, output, { recursive: true });

console.log("Tabsy build complete.");
console.log("Validated PWA entry point, service worker, manifest and icons.");
console.log("Cloudflare Pages build output is dist/ (a copy of site/).");
