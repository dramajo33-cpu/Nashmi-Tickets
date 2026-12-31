# Phase 05 — Experiences discovery (work in progress)
The existing flight/hotel checkout is deliberately unchanged. No migration, payment intent, booking, cancellation, external redirect or simulated inventory is introduced.

Official API reference: https://docs.nuitee.com/docs/experiences-reference
Access: https://docs.nuitee.com/docs/getting-access-to-experiences
Flow: https://docs.nuitee.com/docs/build-an-experiences-booking-flow

- The discovery UI and API routes are closed by default. They require a sandbox key and ADVENTURES_ENABLED=true. Keep that setting false on the deployed worker until the account entitlement is confirmed. Production keys do not enable discovery.
- Existing adventures booking flag remains false. The new adventureDiscovery public flag represents read-only discovery, not bookability.
- Search, detail, availability, participant validation and live slot quote use the documented paths; no sample data is served. Dates and participant categories come from the provider. Currency and language are kept consistent. Quotes are the provider's net amounts, not a final payable retail amount; do not assume the flight/hotel markup or commissions apply to Experiences.
- Unit tests use isolated mock responses from the published schema. Actual account access, actual response compatibility, catalogue, price and booking are not verified. Request sandbox Experiences access in Connect via Request Assistance if not enabled.
- Remaining before opening bookings: confirm commission/markup rules and supported currencies; validate actual response shapes; implement durable experience-specific selection/prebook/Stripe/payment verification/idempotency/reconciliation, booking questions/addons, confirmed voucher and secure booking history/email, cancellation quote and refund settlement, webhook and polling safety, end-to-end sandbox payment and cancellation, owner approval of deployment. Production access requires separate approval.
