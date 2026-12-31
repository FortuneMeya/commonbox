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
- Cloudflare Workers observability and Workers Issues are enabled in the deployment configuration. A deploy workflow smoke check verifies the public home page and health endpoint.
- Stripe webhook signatures are verified with a short timestamp window. Billing changes are driven by verified subscription events.
- Admin review routes check the signed-in account against the `ADMIN_EMAILS` Worker secret.
- New registrations must submit explicit 18+ confirmation and accept the current Terms and Privacy notice; the app stores the confirmation time and terms version, not date of birth.

## Known launch gaps

- Email addresses are not verified, and there is no password-reset flow.
- Password derivation runs in the browser to stay within the Workers Free CPU limit. The Worker receives a salted PBKDF2 verifier rather than the plain-text password; the verifier is still sensitive and is protected in transit by HTTPS.
- The admin-only Activity endpoint returns aggregate counts. Daily visitor records contain a hash of a random first-party cookie and no IP address; records older than 35 days are pruned on the next counter request. Counts are approximate unique browsers, not verified people.
- The operator support and privacy inbox is `fortunemeya@gmail.com`; the operator must keep it monitored and respond to reports.
- Cloudflare's simple rate-limit binding is a regional abuse-control layer, not a strict global quota. It can allow bursts above the configured number. Add a strict shared limiter or stronger bot controls if the threat model requires it.
- A restore drill was completed against an isolated D1 database; production was not modified. The Free plan currently has a seven-day point-in-time recovery window.
- Account authentication, billing, and moderation need a production review using the final Cloudflare account and workers.dev address. The public beta is not a high-assurance identity or messaging service.
- Privacy and terms pages require review for the organization and location that operate the service.

## Secrets and deployment

Never commit `.dev.vars`, Cloudflare API tokens, Stripe secret keys, webhook secrets, customer data, or production database exports. Store Worker-only values using `wrangler secret put`. Keep `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in GitHub Actions secrets. The current 90-day token has account-level Worker Scripts Edit and D1 Edit permissions because Cloudflare does not support limiting those permissions to one Worker or database. Rotate or revoke it if deployment stops, and do not reuse it outside this repository's deployment workflow.

Before deploying a schema change, review the migration and take a database backup. Do not run destructive migrations automatically in the deploy workflow.
