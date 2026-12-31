# Architecture

Commonbox keeps the browser and API on one origin. The Worker owns all `/api/*` routes and forwards non-API requests to the static asset binding so the same security headers cover the full site.

```mermaid
flowchart LR
  Browser["Browser"] --> Worker["Cloudflare Worker"]
  Worker --> Assets["Static assets"]
  Worker --> D1["D1 database"]
  Worker --> Stripe["Stripe API"]
```

## Components

- **Static app:** native HTML, CSS, and JavaScript. User-entered text is inserted with DOM `textContent`; no third-party runtime script is loaded.
- **Worker API:** account, listing, request, message, report, and billing routes. It applies origin checks, field limits, rate limits, authorization, and response headers.
- **D1:** account records, hashed session tokens, listings, borrow requests, private exchange messages, listing reports, and webhook event IDs.
- **Stripe:** hosted checkout and billing portal. Card data stays with Stripe. The Worker verifies webhook signatures and uses subscription events to set the account plan.
- **GitHub Actions:** syntax/config checks, unit tests, and an optional Cloudflare deployment when repository secrets are present.

## Data boundaries

Public listing responses include a display name and neighborhood label. They exclude email, password data, session values, and exact contact fields. Public listing text rejects common email, phone, and street-address patterns, but users should still avoid putting private details in descriptions. Messages are readable only by the two participants in an accepted request. Operator report details are visible only through the admin route when `ADMIN_EMAILS` contains the signed-in email.

## Request lifecycle

1. A borrower sends a pending request for an active listing.
2. The owner accepts or declines. Accepting reserves the listing and declines its other pending requests inside one D1 batch.
3. The two participants can exchange private messages after acceptance.
4. The owner marks the item returned, which restores the listing to active.

## Authentication and browser security

Passwords use browser-side PBKDF2-HMAC-SHA-256 with a random 128-bit salt and 310,000 iterations. The browser obtains the account salt through a same-origin challenge and submits the derived verifier over HTTPS; the Worker does not run the expensive password derivation or receive the plain-text password. A missing account receives a fixed dummy salt and the login response stays generic. The verifier remains sensitive authentication material. Sessions use 256-bit random tokens in `HttpOnly` cookies; only SHA-256 token hashes are stored. Production cookies also set `Secure` and `SameSite=Lax`.

The operator-only Activity route returns aggregate member, listing, request, report, and visitor counts. The homepage records one daily visit per random first-party visitor cookie. Only a SHA-256 hash of that random token is stored with the UTC day; no IP address or account ID is stored in the traffic table. The cookie expires after 30 days and daily rows older than 35 days are pruned on the next counter request. These figures estimate unique browsers, not people.

Mutating browser routes require the exact request origin and JSON content type. SQL inputs are bound parameters. Responses set a restrictive content security policy, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and a permissions policy. HSTS is sent on HTTPS requests.

The configured Cloudflare rate-limit bindings cover authentication and write routes. They are useful for abuse friction but are not a strict global quota; see the launch notes in `SECURITY.md`.

## Local development

Apply all local migrations with `npm run db:local`, then start `npm run dev`. The local D1 database lives under `.wrangler/`. Billing is off until test-mode Stripe secrets are added to an ignored `.dev.vars` file.

## Production setup

Set the production D1 ID in `wrangler.jsonc` and configure the `ADMIN_EMAILS` secret. GitHub Actions applies pending remote D1 migrations before deployment and checks the public home page and health endpoint afterward. Workers Issues is enabled through Wrangler. The deployment token has account-level Worker Scripts Edit and D1 Edit permissions because the Cloudflare permissions cannot be scoped to a single Worker/database. Stripe product, price, API key, and signed webhook setup remain optional and are not configured for this beta.
