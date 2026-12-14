# Tabsy deployment

Tabsy's trial web client is intended to be a static PWA served from `site/`.

## Cloudflare Pages (Git integration)

1. Create a Pages project and connect this repository.
2. Production branch: `main`.
3. Framework preset: `None`.
4. Build command: leave empty when the dashboard permits it. If it requires a command, use `echo "No build required"`.
5. Build output directory: `site`.
6. Do not enter a separate `wrangler deploy` command for a Pages Git-integration project.

The root `wrangler.toml` declares the Pages output directory for Wrangler-based workflows. It does not itself deploy the site.

## Cloudflare Pages CLI

After installing/authenticating Wrangler and creating the Pages project:

```bash
npx wrangler pages deploy site --project-name=tabsy
```

## Important repository status

This commit adds deployment scaffolding only. The full application source archive has not yet been expanded into this repository, so a working app deployment must wait until the PWA files (including `site/index.html`, `site/app.js`, `site/manifest.json`, and `site/sw.js`) are committed.
