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
- [x] Perform a D1 restore drill against the isolated `commonbox-restore-drill` database. Restored its baseline bookmark and confirmed the post-bookmark row was removed; production `commonbox-db` was untouched.
- [x] Configure the `Commonbox Worker errors` Cloudflare monitor for Worker `app` issues, with one-minute checks and email alerts to the operator's approved address.
- [ ] Reassess regional simple rate limits and add a shared limiter or stronger bot controls if real traffic warrants it.

## Accounts and support

- [x] Move PBKDF2 password derivation to the browser so auth does not spend the Workers Free CPU budget; preserve the existing salt/hash format for stored accounts.
- [x] Add operator-only aggregate member/activity and approximate unique-browser counts with a short-lived, first-party visitor identifier.
- [ ] Publish the Free-plan auth change and apply migration `0004_private_traffic_metrics.sql`; then confirm sign-up/sign-in and the Activity tab on the live site.
- [ ] Add real email verification and password recovery before treating accounts as high assurance. Cloudflare Email Sending is selected, but an owned sender domain is still needed. Workers Free only sends to verified destination addresses in the Cloudflare account; arbitrary neighbor recipients require Workers Paid. The operator chose to stay on Free for now, so do not enable a broken production flow or upgrade without approval.
- [x] Require explicit 18+ confirmation and current Terms/Privacy acceptance at registration.
- [x] Publish `fortunemeya@gmail.com` for support, privacy requests, and listing reports; keep the inbox actively monitored.
- [ ] Have California counsel review the privacy notice and terms for a California sole proprietor. A first-pass issue review is recorded in `docs/california-readiness.md`; operator identity and final legal decisions remain for counsel/operator review.
- [ ] Exercise account deletion, report review, request cancellation, and message access with separate real test accounts.

## Billing

- [ ] Create the $8/month Host Pro product and price in Stripe.
- [ ] Add `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, and `STRIPE_WEBHOOK_SECRET` as Worker secrets.
- [ ] Configure and verify the Stripe webhook endpoint at `/api/webhooks/stripe`.
- [ ] Test checkout, cancellation, failed checkout, duplicate webhook delivery, and subscription cancellation in Stripe test mode.
- [x] Keep checkout disabled and state clearly that no payment is taken until the above setup is complete.

## Product readiness

- [ ] Invite two adult neighbors to use their own accounts and test the full borrow/return loop. Keep the test item low-risk and the public neighborhood label broad.
- [ ] Test listing, search, request, acceptance, private messages, return, and archive flows on desktop and mobile with real accounts.
- [ ] Review the moderation queue using a real report and verify the operator can resolve or hide a listing.
- [x] Add the support email, safety guide, privacy notice, and terms to the public site.
- [x] Keep example inventory labeled as samples; do not present sample listings or counts as live activity.
- [x] Run `npm run check` and `npm test` before release.

## Real-neighbor test runbook

Use two adult neighbors on separate accounts and devices. Do not share passwords or publish exact addresses or personal contact details.

1. Neighbor A creates a temporary, low-risk item listing with a broad neighborhood label.
2. Neighbor B finds it and sends a borrow request. A accepts; both exchange a short coordination message and agree on a public handoff spot and return time.
3. A marks the item returned. Confirm both accounts show the expected request status and that the listing can be archived.
4. For moderation, both testers agree that B will report the test listing as inaccurate. The configured operator opens **My shelf → Reports**, reviews it, and resolves or hides it. Confirm the listing is hidden if that action is chosen.
5. Remove the temporary listing and test accounts if the testers no longer want them. Record pass/fail and any confusing step before inviting more people.
