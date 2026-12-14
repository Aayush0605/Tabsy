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
- JSON backup/restore and CSV export.
- Browser-local persistence and offline PWA caching.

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

## Data and limitations

- Data is stored in the current browser/device. Clearing browser storage can remove it; export a JSON backup regularly.
- There is no cloud sync or multi-device collaboration in this trial release.
- The app does not process payments. Shared-fund contributions are tracked separately from expense settlement balances.
- Authentication is intentionally deferred.
- A service worker caches the app shell for offline use and checks for new releases when the app is open and online. Background/offline clients cannot receive an immediate update.

## Android

This repository currently contains the web PWA only. Cloudflare Pages publishes the PWA; it does not build or deploy a separate native Android Gradle application.