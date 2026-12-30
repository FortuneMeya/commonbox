# Commonbox

**Borrow good things nearby.** Commonbox is a local lending shelf for the useful things that sit idle most of the year: a drill, a folding table, a camping stove, or a carpet cleaner.

The product starts with a practical loop: discover an item in your area, ask its owner, coordinate inside the app, and return it. Public listings show a neighborhood label, never a street address or contact details. The free plan supports five active listings. Host Pro is an optional $8 monthly plan for unlimited listings and a borrowing activity summary.

## Product principles

- Make borrowing the first option for one-off needs.
- Keep exact pickup details private until two people agree to an exchange.
- Make the status of every request clear to both sides.
- Build trust through a useful local shelf, not through public personal data.
- Keep the free tier valuable; charge hosts for sustained use and organization.

## Stack

- Cloudflare Workers serves the API and static site from one origin.
- Cloudflare D1 stores accounts, sessions, listings, requests, messages, and billing events.
- Cloudflare rate-limit bindings protect account and write routes.
- Stripe Checkout handles Host Pro subscriptions when billing secrets are configured.
- GitHub Actions runs the checks and can deploy the Worker after cloud credentials are added.
- The browser app uses native HTML, CSS, and JavaScript with no third-party runtime scripts.

## Local development

1. Install Node.js 22 or newer.
2. Run `npm install`.
3. Run `npm run db:local` to apply the local D1 migrations.
4. Copy `.dev.vars.example` to `.dev.vars` if you want to try checkout or webhook routes.
5. Run `npm run dev` and open the local address Wrangler prints.

Local D1 data is created by Wrangler in `.wrangler/` and is ignored by Git. The site and API use the same origin; no CORS setup is needed.

## Cloud deployment

1. Create a Cloudflare D1 database named `commonbox-db` and put its ID in `wrangler.jsonc`.
2. Apply schema changes with `npm run db:remote` before deploying a release that uses them.
3. Add the Worker secrets described in `.dev.vars.example` with `wrangler secret put`.
4. Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` to the GitHub repository Actions secrets.
5. Add the Worker and D1 resources to the same Cloudflare account, then deploy with `npm run deploy` or push to `main` after configuring the workflow.

The database ID is an environment-specific resource identifier, not a secret. API keys and webhook secrets belong in Cloudflare Worker secrets or GitHub Actions secrets, never in tracked files.

## Billing setup

Host Pro is intentionally inactive until a real Stripe product and monthly price are configured. Create an $8/month recurring price, then set `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, and `STRIPE_WEBHOOK_SECRET` as Worker secrets. Point Stripe's webhook at `/api/webhooks/stripe` and subscribe to `checkout.session.completed`, `customer.subscription.updated`, and `customer.subscription.deleted`. The app changes plan status only after a verified webhook; a browser redirect alone does not grant access.

## Account and privacy notes

Commonbox stores a display name, a normalized email address, a password hash, and the records users create. It does not request a phone number or public street address. Passwords are hashed with PBKDF2, sessions use opaque random tokens stored as hashes, and authenticated writes require a same-origin request. Public launch still needs an email verification and account recovery provider, an operator contact, and a reviewed privacy policy for the final business entity.

## Current scope

The application is an early product build. Use it with a real Cloudflare account and real Stripe credentials only after reviewing `SECURITY.md`, setting a production domain, configuring backups and monitoring, and validating the launch checklist. No sample inventory or user counts are presented as real activity.

## License

MIT. See [LICENSE](LICENSE).
