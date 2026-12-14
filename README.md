# Tabsy

Tabsy is a local-first group expense splitter delivered as an installable Progressive Web App (PWA).

## Current trial release

- No sign-in or email authentication.
- Create and switch between groups.
- Manage group members.
- Add, edit and delete expenses.
- Split expenses and calculate balances.
- Suggested settlements and recorded payment history.
- Shared-fund contributions.
- Monthly insights and spending breakdowns.
- Search and filter transaction history.
- Automatic versioned browser backups (latest 12 snapshots) using IndexedDB, with localStorage recovery fallback.
- Full JSON backup/restore and CSV export.
- Unique-code group invitations with shared group records and periodic online sync (requires Cloudflare D1 setup).
- Browser-local persistence and offline PWA caching; shared-group changes sync when online.

## Cloudflare Pages deployment

The repository is configured for **Cloudflare Pages Git integration**. Cloudflare performs the production deployment when a commit reaches the `main` branch. GitHub Actions independently builds and validates the output; it does not deploy through Wrangler and does not require Cloudflare API secrets.

Configure the existing Cloudflare Pages project with:

| Setting | Value |
|---|---|
| Repository | `Aayush0605/Tabsy` |
| Production branch | `main` |
| Root directory | `/` (repository root) |
| Framework preset | `None` |
| Build command | `npm run build` |
| Build output directory | `dist` |

The root build script validates the PWA files and copies `site/` into `dist/`. Keep Cloudflare's Git integration connected to this repository and production branch. Each new push to `main` should trigger a Pages deployment.

### GitHub Actions

- `.github/workflows/validate.yml` builds the site and checks JavaScript, manifest and PWA entry points.
- `.github/workflows/deploy-cloudflare.yml` performs the same deployment-output validation.
- These workflows are build checks only. **Do not add Cloudflare API tokens or account IDs for this setup.**

See [DEPLOYMENT.md](DEPLOYMENT.md) for the deployment checklist and PWA testing steps.

## Run locally

```bash
npm run build
python -m http.server 8000 --directory dist
```

Open http://localhost:8000.

## Group sharing setup (Cloudflare D1)

Group invitations use a private 10-character code. Anyone with the code can read and edit that group's shared records. Do not post invite codes publicly. Email authentication is still deferred.

1. Create a Cloudflare D1 database, for example `tabsy-groups`.
2. Apply the schema from `migrations/0001_shared_groups.sql` to that database (for example with `npx wrangler d1 execute tabsy-groups --remote --file=migrations/0001_shared_groups.sql`).
3. In the Cloudflare Pages project, open **Settings → Functions → D1 database bindings** and add a binding named `TABSY_DB` pointing to the database. Configure both Production and Preview if both environments are used.
4. Trigger a new Pages deployment. The `/api/groups` endpoints are then available to create, fetch and update invited groups.

The app keeps a local copy and continues to work offline. Group changes are sent to D1 when online and other joined browsers check for updates periodically. This first sharing release uses last-write-wins updates; avoid editing the same group simultaneously on multiple devices. A unique invite code is a bearer credential: anyone who obtains it can edit the group.

## Data and limitations

- Every successful save creates an automatic IndexedDB snapshot in that browser (up to 12 recent versions). A localStorage recovery copy is also maintained.
- Browser backups are still on that device. Clearing all site data can remove them; download the full JSON backup regularly for an independent copy.
- The app does not process payments. Shared-fund contributions and fund purchases are tracked separately from personal expense settlement balances.
- Authentication is intentionally deferred.
- A service worker caches the app shell for offline use and checks for new releases when the app is open and online. Background/offline clients cannot receive an immediate update.

## Android

This repository currently contains the web PWA only. Cloudflare Pages publishes the PWA; it does not build or deploy a separate native Android Gradle application.