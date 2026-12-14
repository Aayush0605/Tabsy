# Tabsy

Tabsy is a local-first group expense splitter delivered as an installable Progressive Web App (PWA).

## Current trial build

- No sign-in or email authentication in this trial release.
- Group creation and switching.
- Member management.
- Add, edit, and delete expenses.
- Equal expense splitting with payer credits.
- Simplified settlement suggestions.
- Shared-fund contributions.
- Monthly insights.
- JSON backup/restore and CSV expense export.
- Browser-local persistence and PWA service-worker caching.

## Deploy to Cloudflare Pages

This repository is configured to publish the static PWA from `site/`. There is no build step.

### Cloudflare Pages settings (Git integration)

- Production branch: `main`
- Framework preset: `None`
- Build command: leave blank
- Build output directory: `site`
- Root directory: leave blank (repository root)

### Automatic deployment with GitHub Actions

The workflow at `.github/workflows/deploy-cloudflare.yml` validates the PWA and deploys it on pushes to `main`.

Add these repository Actions secrets under **Settings → Secrets and variables → Actions**:

1. `CLOUDFLARE_API_TOKEN` — token with Cloudflare Pages edit permissions.
2. `CLOUDFLARE_ACCOUNT_ID` — your Cloudflare account ID.
3. `CLOUDFLARE_PROJECT_NAME` — optional; defaults to `tabsy`. The Pages project must already exist.

Then push to `main` or run the workflow manually from the Actions tab.

## Run locally

Serve the `site/` directory with any static HTTP server, for example:

```bash
python -m http.server 8000 --directory site
```

Open http://localhost:8000.

## Data and limitations

- Data is stored in the browser on the current device. Clearing browser storage can remove it; export a JSON backup regularly.
- This trial build does not provide cloud sync or multi-device collaboration.
- It does not process payments or record completed bank transfers.
- Shared-fund contributions are tracked separately from expense settlement balances.
- Authentication is intentionally deferred.
- Cloudflare deployment requires the account secrets above or a one-time Cloudflare Pages Git integration setup.

## Android project

The Android application is a separate Gradle project and is not built or deployed by Cloudflare Pages. Cloudflare serves only the PWA in `site/`.
