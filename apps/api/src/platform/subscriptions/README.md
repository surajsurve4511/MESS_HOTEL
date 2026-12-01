# Product access and SaaS billing

`products.js` verifies existing subscriptions and owner authority. `products.routes.js` lists access and starts explicit one-time trials. `billing.routes.js` owns Razorpay subscription requests and signed events; merchant member receipts are a different ledger.

`releasePolicy.js` implements the 7 October 2026 approved first-release boundary. New DineMaster/StayServe checkouts are blocked; configured MessMaster test checkout is labelled test; live MessMaster requires `MESS_PILOT_LIVE_CHECKOUT_ENABLED=true`. It is intentionally applied only to new/resumed checkout, after authenticated active-owner/input validation and before provider requests. Existing webhooks, history, access periods and cancellation must keep working. Never reinterpret a checkout authorization as a captured payment.

The operator switch does not certify launch readiness. See [demo and release gates](../../../../../docs/operations/CLIENT_DEMO_AND_RELEASE.md) and [billing acceptance](../../../../../docs/operations/ADMIN_AND_TEST_BILLING.md). Do not enable live sales until the relevant foundation, financial, commercial and deployment evidence is signed off. Unit tests mock all providers and database access.
# Customer versus platform authority

The shared `requireProductOwner` customer guard requires persisted `organizations.owner_id`, including for platform administrators. Platform status never grants merchant billing, trial or team authority. Platform operations keep their separate MFA/audited admin route; no support impersonation exception is added. See the [shared authority guide](../../../../../docs/operations/OPERATING_AUTHORITY.md). Business-sensitive MFA and complete support/recovery acceptance remain open.
