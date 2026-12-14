# Tabsy deployment

The trial web client is an offline-capable PWA. The production build copies the contents of `site/` into `dist/`.

## Cloudflare Pages (Git integration)

Use these exact build settings for the connected repository:

1. Repository: `Aayush0605/Tabsy`.
2. Production branch: `main`.
3. Root directory: `/` (repository root).
4. Framework preset: `None`.
5. Build command: `npm run build`.
6. Build output directory: `dist`.

Save and deploy. New pushes to `main` should trigger a new Pages deployment when Git integration is connected to this repository.

## Cloudflare Pages CLI

After installing Wrangler and authenticating with Cloudflare:

```bash
npm run build
npx wrangler pages deploy dist --project-name=tabsy
```

The root `wrangler.toml` also points Wrangler to `dist/`. It does not independently deploy the project.

## Before inviting testers

- Confirm the Pages deployment is successful and opens over HTTPS.
- Install the PWA on Android and desktop.
- Test airplane-mode launch after the first online visit.
- Export a JSON backup and verify restore.
- Trial data is stored locally per browser/device; there is no cloud sync or account recovery.
