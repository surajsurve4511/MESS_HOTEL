# Business admin and Razorpay test billing

Start everything from the repository root with `npm run dev`. The existing admin panel is at http://localhost:5175 and uses the same Supabase accounts as the client app. Only an explicitly authorised platform operator can load protected admin APIs. Sign out and back in after an admin-role change.

The panel now requires recent authenticator verification before protected client data loads. Search, status totals and pagination cover the full matching dataset, not the former first-200 cap. Approval, suspension and restoration require a recorded reason and transactional immutable history. Product subscriptions and billing-configuration readiness remain distinct from cash. Approval grants business eligibility, not paid access; restoration cannot extend a product period. See the [privileged admin policy](PRIVILEGED_ADMIN_ACCESS.md) for first-use MFA and manual acceptance steps.

8 October integrity update: migrations 030–031 supply audited application rejection and access transitions and full-dataset directory aggregates, while legacy manual `/activate-plan` and unaudited business-ID mutation are disabled server-side. Remaining owner MFA, appeal/audit export, scoped support, reconciliation/revenue/operations health are recorded in the implementation plan. New owners finish [explicit business setup](RESUMABLE_ACCOUNT_SETUP.md) after email confirmation before appearing in the approval queue. These changes are not production certification.

## Test billing

Release boundary approved 7 October 2026: only fixed-period MessMaster is a pilot candidate. DineMaster/StayServe are previews and new/resumed checkout is blocked by the API. Existing cancellation and provider event processing are preserved; this does not cancel old subscriptions at Razorpay. MessMaster test checkout is labelled explicitly. Live checkout is disabled unless the server operator sets `MESS_PILOT_LIVE_CHECKOUT_ENABLED=true` **after** completing the [release gates](CLIENT_DEMO_AND_RELEASE.md). Do not enable this switch simply because keys are present.

Private keys are loaded from `apps/api/.env`; exported key CSVs are ignored by Git. Never put the key secret in frontend variables, screenshots, logs or chat. The test-plan setup script refuses live keys:

```sh
cd apps/api
node scripts/setup-test-billing.mjs --confirm-test-plans
```

It creates or reuses the six exact monthly INR plans and prints non-secret plan-ID configuration. Preserve the resulting `RAZORPAY_PLAN_*` entries in the private backend environment. Restart the backend after changing environment configuration.

HUMAN REVIEW REQUIRED: add a Test Mode webhook in the Razorpay dashboard pointing to a reachable HTTPS deployment or an explicitly chosen development tunnel at `/api/saas-billing/webhook`. Use the private `RAZORPAY_WEBHOOK_SECRET` value from your backend `.env` in the dashboard's webhook secret field. Do not paste it in chat. Subscribe to `subscription.authenticated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed` and `subscription.paused`. A local localhost URL is not reachable by Razorpay. Setting a secret alone does not configure webhook delivery.

Manually test a client's approval, trial, checkout authorisation, captured-charge webhook activation, refresh/relogin, cancellation and denied access after suspension. Checkout authorisation alone must not grant a paid subscription. No browser automation or heavy builds are run without permission.
