# Security policy

## Reporting a vulnerability

Do not open a public issue for a suspected vulnerability or include real account, payment, or personal data in a report. Use GitHub's private vulnerability reporting for this repository. The repository owner should enable that feature before the project is made public and add a monitored operator contact before a public beta.

Please include the affected route or file, the conditions needed to reproduce the issue, the likely impact, and a suggested fix when possible. Allow time for a fix before sharing details publicly.

## Current safeguards

- Passwords are hashed with PBKDF2-HMAC-SHA-256 and unique per-account salts.
- Sessions use random opaque tokens; D1 stores only their SHA-256 hashes.
- Production session cookies are `Secure`, `HttpOnly`, and `SameSite=Lax`.
- Browser writes require an exact same-origin `Origin` header.
- API inputs have size and field limits; SQL uses prepared statements.
- Static assets and API responses pass through a restrictive content security policy and standard security headers.
- Stripe webhook signatures are verified with a short timestamp window. Billing changes are driven by verified subscription events.
- Admin review routes check the signed-in account against the `ADMIN_EMAILS` Worker secret.

## Known launch gaps

- Email addresses are not verified, and there is no password-reset flow.
- Operator support and privacy contact details must be configured by the operator.
- Cloudflare's simple rate-limit binding is a regional abuse-control layer, not a strict global quota. It can allow bursts above the configured number. Add a strict shared limiter or stronger bot controls if the threat model requires it.
- Account authentication, billing, moderation, and database restore procedures need a production review using the final Cloudflare account and domain.
- Privacy and terms pages require review for the organization and location that operate the service.

## Secrets and deployment

Never commit `.dev.vars`, Cloudflare API tokens, Stripe secret keys, webhook secrets, customer data, or production database exports. Store Worker-only values using `wrangler secret put`. Keep `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in GitHub Actions secrets. Use a narrowly scoped Cloudflare token that can deploy this Worker and access its D1 database only.

Before deploying a schema change, review the migration and take a database backup. Do not run destructive migrations automatically in the deploy workflow.
