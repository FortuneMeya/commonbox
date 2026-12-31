# Commonbox

**Borrow good things nearby.** Commonbox is a local lending shelf for the useful things that sit idle most of the year: a drill, a folding table, a camping stove, or a carpet cleaner.

The product starts with a practical loop: discover an item in your area, ask its owner, coordinate inside the app, and return it. Listings use a neighborhood label instead of a separate address field, and the server rejects common email, phone, and street-address patterns in public text. The free plan supports five active listings. Host Pro is an optional $8 monthly plan for unlimited listings and a borrowing activity summary.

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
- Stripe Checkout and the Billing Portal handle Host Pro subscriptions when billing secrets are configured.
- Operator-only listing reports provide a moderation queue when `ADMIN_EMAILS` is configured.
- GitHub Actions runs the checks and can deploy the Worker after cloud credentials are added.
- The browser app uses native HTML, CSS, and JavaScript with no third-party runtime scripts.

## Local development

1. Install Node.js 22 or newer.
2. Run `npm install`.
3. Run `npm run db:local` to apply the local D1 migrations.
4. Copy `.dev.vars.example` to `.dev.vars` and replace `ADMIN_EMAILS` with your operator account email for local report review.
5. Run `npm run check` and `npm test`.
6. Run `npm run dev` and open the local address Wrangler prints.

Local D1 data is created by Wrangler in `.wrangler/` and is ignored by Git. The site and API use the same origin; no CORS setup is needed.

## Cloud deployment

1. Create a Cloudflare D1 database named `commonbox-db` and set its database ID in `wrangler.jsonc`.
2. Create the `app` Worker in the same account and enable its `workers.dev` route. With the `commonbox.workers.dev` account subdomain, the public URL is `https://app.commonbox.workers.dev`.
3. Add `ADMIN_EMAILS` to GitHub Actions secrets for report review. The deploy workflow syncs it to the Worker. Add billing secrets described in `.dev.vars.example` only if billing is enabled.
4. Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` to the GitHub repository Actions secrets. The token uses only Worker Scripts Edit and D1 Edit for this Cloudflare account and expires after 90 days. Cloudflare does not offer per-Worker or per-database resource scoping for these permissions, so the token covers every current or future Worker and D1 database in the account.
5. Push to `main`. GitHub Actions runs checks, applies pending remote D1 migrations, deploys the Worker and static assets, then verifies the public page and health endpoint.

The database ID is an environment-specific resource identifier, not a secret. API keys and webhook secrets belong in Cloudflare Worker secrets or GitHub Actions secrets, never in tracked files.

## Billing setup

Host Pro is intentionally inactive until a real Stripe product and monthly price are configured. Create an $8/month recurring price, then set `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, and `STRIPE_WEBHOOK_SECRET` as Worker secrets. Point Stripe's webhook at `/api/webhooks/stripe` and subscribe to `checkout.session.completed`, `customer.subscription.updated`, and `customer.subscription.deleted`. The app changes plan status only after a verified webhook; a browser redirect alone does not grant access. Subscribers can manage or cancel through the Stripe Billing Portal.

## Security model

- Browser-side PBKDF2-HMAC-SHA-256 password derivation with a per-user random salt (310,000 iterations); the Worker never receives the plain-text password.
- Opaque 256-bit session cookies; only SHA-256 token hashes are stored in D1.
- `HttpOnly`, `SameSite=Lax`, and production `Secure` cookie attributes.
- Exact-origin checks on browser write requests; no cross-origin API access.
- Parameterized D1 queries, bounded JSON bodies, and role checks for item, request, message, billing, and moderation routes.
- Restrictive content security policy and standard browser security headers on static assets and API responses.
- Stripe webhook signature validation with a five-minute timestamp window and event idempotency.
- User-confirmed account deletion for free accounts; active subscriptions must be cancelled first.

Cloudflare's built-in rate-limit binding is an abuse-control layer, not a globally strict quota. Review `docs/architecture.md` and `SECURITY.md` before a public beta.

## Account and privacy notes

Commonbox stores a display name, a normalized email address, a password hash, adult eligibility confirmation time and accepted terms version, and the records users create. It does not request a phone number or a dedicated street-address field. Email verification and account recovery are not available yet. The published privacy policy and terms still need review for the final organization operating the service.

The operator-only Activity tab shows registered members, active listings, requests, open reports, and approximate unique-browser counts for the current day, 7 days, and 30 days. A random first-party cookie supports those counts. Visitor identifiers expire after 30 days; rows older than 35 days are pruned when the counter next runs. The counter does not store IP addresses or connect visits to account identities. Cloudflare Worker analytics remains the place to inspect total request volume and errors.

## Current scope

The application is an early beta on `app.commonbox.workers.dev`. Workers Issues monitoring is configured in Wrangler. A restore drill was completed against an isolated D1 database; production was not modified. Review `SECURITY.md` and `docs/launch-checklist.md` before relying on it for important exchanges. Email verification, account recovery, and Stripe billing are not configured. The operator Activity tab contains only aggregate live counts; no sample inventory or fabricated user counts are presented as real activity.

## License

MIT. See [LICENSE](LICENSE).
