# Tabsy deployment

Tabsy is deployed as a **Cloudflare Worker with static assets** (not Cloudflare Pages). The build copies the PWA from `site/` into `dist/`, and the Worker handles the group-sharing API.

## Cloudflare Workers Builds

Use these settings for the connected repository:

1. Repository: `Aayush0605/Tabsy`.
2. Production branch: `main`.
3. Root directory: `/` (repository root).
4. Build command: `npm run build`.
5. Deploy command: `npx wrangler deploy`.

The root `wrangler.toml` is the source of truth. It deploys `worker/index.js` and serves static files from `dist/`. Do not use `wrangler pages deploy`.

## Enable group invitations (one-time Cloudflare setup)

The group API requires a D1 database:

1. In Cloudflare Dashboard, open **Workers & Pages → D1 SQL Database** and create a database named `tabsy-groups`.
2. Open that database's **Console** and run the SQL from `migrations/0001_shared_groups.sql` (copy/paste the complete file).
3. Open **Workers & Pages → tabsy → Settings → Bindings**.
4. Add a **D1 database** binding with variable name exactly `TABSY_DB` and select `tabsy-groups`.
5. Save and redeploy the `tabsy` Worker.

Until the binding exists, the app itself still loads, but invite and join API requests return a clear configuration error. The Worker code and static PWA are deployed together.

## Local deployment

After installing Wrangler and authenticating with Cloudflare:

```bash
npm run build
npx wrangler deploy
```

## Before inviting testers

- Confirm the Worker deployment is successful and opens over HTTPS.
- Confirm `/api/groups` no longer returns the configuration error after D1 binding.
- Create an invite on one browser and join it from a second browser/device.
- Add a test expense and contribution; confirm the other browser receives the changes.
- Install the PWA on Android and desktop.
- Test airplane-mode launch after the first online visit.
- Export a JSON backup and verify restore.

## Sharing and data notes

- Invite codes are bearer credentials: anyone who has a code can read and edit that group. Share privately.
- The initial sync uses last-write-wins. Avoid editing the same group simultaneously on multiple devices.
- Automatic browser snapshots are local to each browser/device. Keep periodic JSON exports as independent backups.
- Email authentication is intentionally deferred for this release.
