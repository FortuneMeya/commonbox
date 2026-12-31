# California privacy and terms first-pass review

Review date: December 30, 2026  
Scope: Commonbox public beta, operated by a California individual / sole proprietor. This is issue spotting, not legal advice or attorney approval.

## Findings

- The site links to its privacy notice in the public footer and includes a last-updated date. California DOJ says CalOPPA applies to commercial websites and online services collecting personal information from California consumers and requires a conspicuously posted privacy policy.
- The current notice identifies account, listing, request, message, cookie, and conditional Stripe data; describes service uses and names Cloudflare and Stripe; and explains account deletion and the D1 recovery window.
- The notice does not clearly describe the categories of sources (for example, information supplied by members and information generated through use), how a person can request correction or access beyond existing account controls, or how Commonbox will notify members about material policy changes.
- Add the selected transactional email provider to the provider disclosure after it is configured. Keep the notice aligned with actual collection and delivery behavior.
- Cloudflare Email Sending is the selected provider but is not configured. The operator still needs a sender domain and chose to remain on Workers Free; Cloudflare documents that Free sends only to verified destination addresses in the account. Verification and recovery for arbitrary neighbor addresses therefore remain blocked until the plan or provider path changes.
- The Terms explain the coordination service, member conduct, beta state, account deletion, and that checkout is disabled. They do not specify governing law or detailed dispute, damage, and liability treatment. Have counsel decide whether and how those clauses should be added; do not copy a generic waiver into production.
- CCPA coverage depends on facts not supplied here: for-profit status, revenue, number of California consumers/households whose data is bought/sold/shared, and whether at least half of revenue comes from selling/sharing personal information. The current public notice says Commonbox does not sell account data and does not use third-party advertising trackers. Counsel should confirm applicability as the service grows.

## Before broad public promotion

1. Ask California counsel to review the current Privacy and Terms pages, including user-to-user lending, item damage/injury, moderation, account deletion, and support obligations.
2. Decide what operator/business name should appear publicly and whether the current support email is the complete privacy request channel.
3. Add a clear access/correction request route and a material-change notice process to the privacy notice, then verify that the product can honor those promises.
4. Recheck the notice after the email provider is selected and deployed.

## Official references

- California DOJ, “How to Read a Privacy Policy”: https://oag.ca.gov/node/36676
- California DOJ, “How to Read a Privacy Policy” (privacy rights and policy content): https://www.oag.ca.gov/privacy/facts/online-privacy/privacy-policy
- California Privacy Protection Agency, CCPA FAQs and business thresholds: https://cppa.ca.gov/faq
- California Privacy Protection Agency, updated CCPA thresholds effective January 1, 2027: https://cppa.ca.gov/regulations/cpi_adjustment
