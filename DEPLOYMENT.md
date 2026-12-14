# Tabsy deployment

The trial web client is an offline-capable PWA. The production build copies the contents of `site/` into `dist/`.

## Cloudflare Workers Builds

The existing Cloudflare service is a Worker named `tabsy`, so deploy it as a Worker with static assets (not as a Pages project).

Use these build settings for the connected repository:

1. Repository: `Aayush0605/Tabsy`.
2. Production branch: `main`.
3. Root directory: `/` (repository root).
4. Build command: `npm run build`.
5. Deploy command: `npx wrangler deploy`.

The root `wrangler.toml` configures `dist/` as the Worker static assets directory. Do not use `wrangler pages deploy` for this Worker service.

## Local deployment

After installing Wrangler and authenticating with Cloudflare:

```bash
npm run build
npx wrangler deploy
```

## Before inviting testers

- Confirm the Worker deployment is successful and opens over HTTPS.
- Install the PWA on Android and desktop.
- Test airplane-mode launch after the first online visit.
- Export a JSON backup and verify restore.
- Trial data is stored locally per browser/device; there is no cloud sync or account recovery.
