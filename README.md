# Tabsy

Tabsy is a local-first group expense splitter delivered as an installable Progressive Web App (PWA).

## Current trial release

- No sign-in or email authentication.
- Create and switch between groups.
- Manage group members.
- Add, edit and delete expenses.
- Split expenses and calculate balances.
- Suggested settlements and recorded payment history.
- Shared-fund contributions and shared-fund spending ledger.
- Monthly insights and spending breakdowns.
- Search and filter transaction history.
- Automatic versioned browser backups (latest 12 snapshots) using IndexedDB, with localStorage recovery fallback.
- Full JSON backup/restore and CSV export.
- Unique-code group invitations with shared group records and periodic online sync (requires Cloudflare D1 setup).
- Browser-local persistence and offline PWA caching; shared-group changes sync when online.

## Cloudflare Workers deployment

Tabsy is deployed as a **Cloudflare Worker with static assets**, not as a Pages project. Cloudflare Workers Builds should use:

| Setting | Value |
|---|---|
| Repository | `Aayush0605/Tabsy` |
| Production branch | `main` |
| Root directory | `/` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |

The root `wrangler.toml` configures `worker/index.js` as the Worker entrypoint and `dist/` as static assets. The Worker serves the PWA and handles the `/api/groups` routes.

See [DEPLOYMENT.md](DEPLOYMENT.md) for the D1 setup and testing checklist.

## Run locally

```bash
npm run build
python -m http.server 8000 --directory dist
```

Open http://localhost:8000. Group sharing APIs require a deployed Worker and configured D1 database.

## Enable group invitations (Cloudflare D1)

Group invitations use a private 10-character code. Anyone with the code can read and edit that group's shared records. Do not post invite codes publicly. Email authentication is still deferred.

1. In Cloudflare Dashboard, open **Workers & Pages → D1 SQL Database** and create a database named `tabsy-groups`.
2. Copy its **Database ID** and send it to the project maintainer so it can be added to `wrangler.toml` under the `TABSY_DB` binding. Wait for that code change to deploy before testing invites.
3. Open the database's SQL Console and run the complete contents of `migrations/0001_shared_groups.sql`.

Until the D1 binding is configured and deployed, the PWA loads normally but invite/join requests return a configuration error. After binding, create an invite in one browser and join it from another browser/device.

The app keeps a local copy and continues to work offline. Group changes are sent to D1 when online and other joined browsers check for updates periodically. This first sharing release uses last-write-wins updates; avoid editing the same group simultaneously on multiple devices. A unique invite code is a bearer credential: anyone who obtains it can edit the group.

## Data and limitations

- Every successful save creates an automatic IndexedDB snapshot in that browser (up to 12 recent versions). A localStorage recovery copy is also maintained.
- Browser backups are still on that device. Clearing all site data can remove them; download the full JSON backup regularly for an independent copy.
- The app does not process payments. Shared-fund contributions and fund purchases are tracked separately from personal expense settlement balances.
- Authentication is intentionally deferred.
- A service worker caches the app shell for offline use and checks for new releases when the app is open and online. Background/offline clients cannot receive an immediate update.

## Android

This repository currently contains the web PWA only. The Cloudflare Worker publishes the PWA; it does not build or deploy a separate native Android Gradle application.
