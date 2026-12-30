# Launch checklist

## Cloud and reliability

- [x] Create the production D1 database and set its ID in `wrangler.jsonc`.
- [x] Create the `app` Worker and set the account subdomain to `commonbox.workers.dev`.
- [ ] Apply reviewed migrations with `npm run db:remote` and confirm the migration list.
- [ ] Configure `ADMIN_EMAILS` with the operator account that will review listing reports.
- [ ] Add a Worker-scoped deploy token and the account ID to GitHub Actions secrets.
- [ ] Deploy Commonbox and verify the public URL, auth, cookies, headers, and API health.
- [ ] Attach a production domain and verify HTTPS, HSTS, cookies, redirects, and the CSP.
- [ ] Configure D1 backups or exports and perform a restore drill.
- [ ] Configure Cloudflare observability and an alert path for Worker errors and repeated 429s.
- [ ] Check the Cloudflare simple rate-limit behavior against the expected abuse model; add stricter shared controls if needed.

## Accounts and support

- [ ] Add an email verification provider and a secure password-reset flow.
- [ ] Choose the supported age policy and make it clear before account creation.
- [ ] Add a monitored operator privacy and support contact to the site.
- [ ] Review privacy and terms with the organization that will operate the service.
- [ ] Test account deletion, report review, request cancellation, and message access with separate accounts.

## Billing

- [ ] Create the real $8/month Host Pro product and price in Stripe.
- [ ] Add `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, and `STRIPE_WEBHOOK_SECRET` as Worker secrets.
- [ ] Configure the webhook endpoint at `/api/webhooks/stripe` for checkout completion and subscription create, update, and delete events.
- [ ] Test successful checkout, cancellation, failed checkout, duplicate webhook delivery, and subscription cancellation in Stripe test mode.
- [ ] Confirm that payment card details never enter Commonbox forms or logs.

## Product readiness

- [ ] Test listing, search, request, acceptance, private messages, return, and archive flows on desktop and mobile.
- [ ] Review moderation actions and confirm a report can be resolved or used to hide a listing.
- [ ] Add an in-app support path before inviting a broad public audience.
- [ ] Remove any sample credentials and confirm no real user data or database dump is tracked.
- [ ] Run `npm run check` and `npm test` on the release commit.
