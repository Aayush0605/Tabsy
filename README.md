# Tabsy

Tabsy is a local-first group expense tracker for shared trips, events, homes and everyday group spending.

## Trial release

The first trial is an installable, offline-capable Progressive Web App. Authentication is intentionally excluded: no email OTP, Google Sign-In, or account setup is required. Data is stored in the browser on the device.

### Included in this PWA trial

- Create and switch between multiple groups.
- Add and remove group members.
- Record expenses, choose the payer, date and people sharing each expense.
- Calculate member balances from recorded expenses.
- Generate simplified suggested settlement transfers.
- Record member contributions to a shared fund.
- View recent transactions, monthly spending and payer totals.
- Export expense CSV and full JSON backup; restore a JSON backup.
- Light/dark appearance, responsive mobile navigation and offline shell caching.

### Important trial limitations

- Data is local to the browser/device. Clearing browser storage can erase it; export backups regularly.
- There is no cloud sync or multi-device collaboration in this trial.
- Suggested settlements are calculations only; recording actual settlement payments is not yet supported.
- Shared-fund contributions are tracked separately and are not automatically applied to expense balances.
- This is a trial PWA, not yet a signed Android release.

## Run locally

Serve the site directory with any static HTTP server. For example:

```bash
python -m http.server 8080 --directory site
```

Then open http://localhost:8080. Service workers require localhost or HTTPS.

## Cloudflare Pages

Connect this repository to Cloudflare Pages:

- Production branch: main
- Framework preset: None
- Build command: empty (or echo "No build required" if required)
- Build output directory: site

See DEPLOYMENT.md.

## Privacy

No authentication or remote database is used by this PWA. Group information and expenses remain in browser local storage unless the user exports and shares a backup. Do not commit real user data, signing keys, private keys, service-account credentials, or local environment files.
