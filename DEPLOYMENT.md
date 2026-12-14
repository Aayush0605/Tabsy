# Tabsy deployment

The trial web client is a static, offline-capable PWA in site/. It requires no build step and no authentication secrets.

## Cloudflare Pages (Git integration)

1. Create a Cloudflare Pages project and connect Aayush0605/Tabsy.
2. Production branch: main.
3. Framework preset: None.
4. Build command: leave empty (or use echo "No build required" if the dashboard requires a command).
5. Build output directory: site.
6. Save and deploy.

Subsequent pushes to main should trigger a new Pages deployment automatically after Git integration is configured.

## Cloudflare Pages CLI

After installing Wrangler and authenticating with Cloudflare:

```bash
npx wrangler pages deploy site --project-name=tabsy
```

The root wrangler.toml records the Pages output directory; it does not independently deploy the project.

## Before inviting testers

- Confirm the Pages deployment is successful and opens over HTTPS.
- Install the PWA on Android and desktop.
- Test airplane-mode launch after the first online visit.
- Export a JSON backup and verify restore.
- Remember that trial data is stored locally per browser/device; there is no cloud sync or account recovery.
