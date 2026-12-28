# External setup checklist

## Administrative access
The administrative dashboard is read-only and has independent two-factor access. Configure a random access credential and store only its SHA-256 digest in `ADMIN_ACCESS_HASH`. Generate a separate Base32 TOTP secret and enroll it in the owner's authenticator app; store it as server secret `ADMIN_TOTP_SECRET`. Never put either in GitHub or customer pages. No admin is enabled by default. TOTP replay is denied within the server validity window.

## Payment reconciliation
The customer booking status now refreshes pending bookings at intervals, and the admin dashboard allows a pending booking to be reconciled by reading its provider record. The original Book call carries the internal client reference; unknown provider outcomes are never retried as Book. Webhook signing needs account-side registration and a shared secret from provider support; it is not enabled. Automated scheduled jobs, final refund event reconciliation and audit retention must be completed before live sales.

## Email
Use a verified Nashmi Tickets sender on Resend. The connected verified Dramajo domain is not used. Configure `RESEND_API_KEY`, `EMAIL_FROM` only after sender verification. Confirmations are triggered after provider confirmation, not payment redirection; email failures cannot duplicate payment or booking.

## Legal and live launch
Provide the business's verified name, registration/licence where applicable, physical address, legal contact and support email for both languages. Review privacy, consumer rights, terms, cancellation, merchant of record, settlement and tax obligations. No real sales before all acceptance criteria and production approvals.
