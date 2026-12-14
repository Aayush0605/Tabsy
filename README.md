# Tabsy

Tabsy is a group expense-splitting application for shared trips, events, and households.

## Trial direction

The first trial release is an offline-first, installable Progressive Web App (PWA). Authentication and cloud account features are intentionally deferred for this trial.

Planned trial capabilities include:

- Group and member management
- Shared expense and contribution tracking
- Group balances and settlement calculations
- Debt simplification
- Spending analytics and transaction history
- Local backup and restore
- Responsive, restrained glassmorphism UI
- PWA installation and offline support

## Project layout

- `site/` — static PWA source and deployment output (to be uploaded).
- `app/` — Android wrapper source (to be uploaded).
- `wrangler.toml` — Cloudflare Pages output configuration.
- `DEPLOYMENT.md` — deployment instructions.
- `.github/workflows/validate.yml` — repository validation workflow.

## Deploying the PWA

For Cloudflare Pages Git integration, use:

- Production branch: `main`
- Framework preset: `None`
- Build command: empty (or `echo "No build required"` if mandatory)
- Build output directory: `site`

See [DEPLOYMENT.md](DEPLOYMENT.md) for details.

## Repository status

This repository currently contains the initial documentation and deployment scaffolding. The full PWA and Android application source from the trial archive has not yet been committed. Do not deploy until the `site/` application files are present.

## Privacy

Do not commit private keys, signing keystores, service-account credentials, real user data, or local `.env` files.
