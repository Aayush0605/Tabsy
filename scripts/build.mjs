import { access, readFile } from "node:fs/promises";

const required = [
  "site/index.html",
  "site/app.js",
  "site/sw.js",
  "site/manifest.json",
  "site/icon.svg"
];

for (const file of required) {
  await access(file);
}

JSON.parse(await readFile("site/manifest.json", "utf8"));
console.log("Tabsy static PWA build checks passed. Cloudflare Pages output: site/");
