# Launch checklist

## Cloud and reliability

- [x] Create the production D1 database and configure its ID in `wrangler.jsonc`.
- [x] Deploy the `app` Worker at `https://app.commonbox.workers.dev`.
- [x] Apply the initial schema and listing-report migration to production D1.
- [x] Configure `ADMIN_EMAILS` with the operator account that reviews listing reports.
- [x] Store the Cloudflare deploy token and account ID in GitHub Actions secrets. The 90-day token has account-level Worker Scripts Edit and D1 Edit permissions.
- [x] Run checks, apply pending remote migrations, deploy, and smoke-check the public page and health endpoint in GitHub Actions.
- [x] Enable Workers observability and Workers Issues in `wrangler.jsonc`.
- [x] Keep the selected free `workers.dev` address. A custom domain is optional and not configured.
- [ ] Perform a D1 restore drill. The Free plan currently provides a seven-day point-in-time recovery window.
- [ ] Configure an alert destination for recurring Worker errors. Workers Issues is enabled, but email or other alert delivery has not been configured.
- [ ] Reassess regional simple rate limits and add a shared limiter or stronger bot controls if real traffic warrants it.

## Accounts and support

- [ ] Add a verified email provider and secure password recovery before treating accounts as high assurance.
- [x] Require explicit 18+ confirmation and current Terms/Privacy acceptance at registration.
- [x] Publish `fortunemeya@gmail.com` for support, privacy requests, and listing reports; keep the inbox actively monitored.
- [ ] Have the final service operator review the privacy notice and terms for the relevant location and business structure.
- [ ] Exercise account deletion, report review, request cancellation, and message access with separate real test accounts.

## Billing

- [ ] Create the $8/month Host Pro product and price in Stripe.
- [ ] Add `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, and `STRIPE_WEBHOOK_SECRET` as Worker secrets.
- [ ] Configure and verify the Stripe webhook endpoint at `/api/webhooks/stripe`.
- [ ] Test checkout, cancellation, failed checkout, duplicate webhook delivery, and subscription cancellation in Stripe test mode.
- [x] Keep checkout disabled and state clearly that no payment is taken until the above setup is complete.

## Product readiness

- [ ] Invite a small group of adult neighbors to create real listings and test the full borrow/return loop.
- [ ] Test listing, search, request, acceptance, private messages, return, and archive flows on desktop and mobile with real accounts.
- [ ] Review the moderation queue using a real report and verify the operator can resolve or hide a listing.
- [x] Add the support email, safety guide, privacy notice, and terms to the public site.
- [x] Keep example inventory labeled as samples; do not present sample listings or counts as live activity.
- [x] Run `npm run check` and `npm test` before release.
