# HospitalityOS subscription products

For the proposed next release scope, business rules and acceptance criteria, see the [HospitalityOS SRS](HOSPITALITYOS_SRS.md). This document records earlier implementation work; its historical verification results are not a current release certification.

Updated 2026-10-02. This supersedes the earlier one-time-sale recommendation: the owner has chosen three independently subscribed products. AR is deferred and is disabled in normal guest menus unless `VITE_ENABLE_AR=true`.

## Commercial hypothesis

| Product | First customer segment | Starter/month | Growth/month | Core value |
| --- | --- | ---: | ---: | --- |
| MessMaster | Independent hostel/PG messes | ₹999 | ₹2,499 | Meal visibility, attendance and member dues |
| DineMaster | Independent restaurants and hotel restaurants | ₹1,499 | ₹3,499 | Ordering, kitchen fulfilment and settlement |
| StayServe | Independent hotels and lodges | ₹1,999 | ₹4,999 | Verified guest ordering and food-service folios |

These are **pilot hypotheses**, not validated willingness-to-pay or earnings forecasts. The shared catalogue is `messmaster/shared/products.json`. Trials last 14 days, once per organisation/product. Catalogue features describe intended scope. Member, table and location allowances are not fully enforced yet; room limits are enforced in the new transactional room creation function. Do not advertise hard limits or completed features before acceptance testing.

Start selling one repeatable outcome to one local customer segment. Interview operators, onboard a few paid pilots, measure weekly usage, support hours and churn, then validate each price. Charge separately for migration/training if necessary; do not promise unlimited support. Offer adjacent products when a customer's actual operation needs them. Revenue is not profit: payment fees, tax, hosting, acquisition and support remain costs.

Recurring operational software is an established category: [Gofrugal publishes recurring pricing options](https://www.gofrugal.com/plans-pricing.html). This is evidence of the business model, not validation of our prices.

## Implemented in this iteration

- `/products`: public catalogue, works independently of authentication startup.
- `/platform`: authenticated product trials, subscriptions, cancellation requests and event history.
- `/mess-operations` and `/restaurant-operations`: focused entry points to existing modules, **not rebuilt ordering engines**.
- `/room-service`: staff rooms, finite service-menu allocations, guest check-in, private links, kitchen/delivery transitions, staff-recorded collection, checkout and recent order history.
- `/stay#<private-token>`: guest menu, server-priced orders, immutable persisted retry requests and food-service balance. The token is sent in a header, never a server URL. Only its SHA-256 hash is stored in the database.
- Recurring provider subscriptions replace unsafe legacy one-time SaaS checkout. Server-side owner checks, exact monthly INR plan matching, raw signed webhooks, captured-payment/invoice association, replay protection and out-of-order event checks.
- Org-scoped role checks replace the incorrect policy alias and remove the single-user admin fallback.

Room-service totals use integer paise. Orders and serving allocation updates commit together. Guests cannot select another stay or submit a price. Checkout requires no pending orders and a fully settled food-service folio. Service menu allocation is **not ingredient inventory**. Cash/UPI/card settlement records the staff's assertion of receipt; it does not confirm receipt from a bank. Accommodation billing, statutory GST invoice generation and a full PMS are not implemented.

## Supabase connection and migration

The existing frontend/backend project connection is configured and the REST read-only check succeeds. On 2026-10-02, the supplied `prod-ca-2021.crt` passed certificate/hostname verification. Both product migrations were validated in a rollback transaction, installed on project `axhuylprunsmngrmknwp`, and tested again using rollback-only fixtures. Existing counts remained 4 organisations, 18 profiles and 5 locations; zero test organisations remained. Never disable certificate verification.

Download the database CA certificate from the project's Dashboard → Database Settings → SSL Configuration, following [Supabase's psql instructions](https://supabase.com/docs/guides/database/psql). Save it locally and privately configure `SUPABASE_DB_CA_PATH=/absolute/path/to/certificate.crt` in `messmaster/.env`. A CA certificate is not a database password. Never paste service-role keys or database passwords in chat or commit `.env`.

From `messmaster/`, inspect first:

```sh
node scripts/supabase-products.mjs --preflight --project=axhuylprunsmngrmknwp
```

After preflight, a backup and migration review, the authorised additive migration command is:

```sh
node scripts/supabase-products.mjs --apply --keep-existing-data --project=axhuylprunsmngrmknwp
```

It applies the missing product, room-service, revision, team and invitation migrations (`016` through `020`); it never resets existing tables. Each migration is transactional, but the migrations are separate transactions. All five are installed and verified on the actual project. The new tables deny direct client access except own-org read policies on product subscriptions/events; operational data is accessed through the API. Privileged RPCs were verified to deny anonymous/authenticated execution and permit `service_role` only. The supplied root-level certificate is detected automatically; `SUPABASE_DB_CA_PATH` can override its location.

To repeat read-only verification or test-only transactional checks:

```sh
node scripts/supabase-products.mjs --verify --project=axhuylprunsmngrmknwp
node scripts/supabase-products.mjs --test-rollback --project=axhuylprunsmngrmknwp
```

The rollback suite refuses to overwrite its fixed test IDs. It creates labelled test-only organisations and locations and rolls back their room, order, trial and payment-event fixtures. It references an existing profile only as a settlement actor foreign key; it does not modify that profile. SQL validation covered replay, tenant isolation, serving rollback, state transitions, settlement, checkout, cancellation, webhook chronology and privileged execution. Real-user authentication, browser/API end-to-end and concurrent transactions still require acceptance testing.

Billing requires server-only `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and six plan IDs: `RAZORPAY_PLAN_MESS_STARTER`, `RAZORPAY_PLAN_MESS_PRO`, `RAZORPAY_PLAN_RESTAURANT_STARTER`, `RAZORPAY_PLAN_RESTAURANT_PRO`, `RAZORPAY_PLAN_ROOM_SERVICE_STARTER`, `RAZORPAY_PLAN_ROOM_SERVICE_PRO`. Create/verify plans in **test mode first** with exact catalogue amounts, monthly interval one and INR. The checkout callback never grants paid access; a verified charge webhook does. See [Razorpay subscription integration](https://razorpay.com/docs/payments/subscriptions/integration-guide/) and [raw webhook validation](https://razorpay.com/docs/webhooks/validate-test/).

## Verification and release gates

`npm run build` passes. Focused `npm run test:products` passes 89 isolated tests; earlier AR tests pass 77 tests (166 total). Focused frontend lint and six mocked invitation browser checks pass. Supabase rollback suites also pass. Coverage percentage was not measured; these checks are not real-email/live-JWT browser acceptance.

### Staff activation update

Migration `020_staff_invitations.sql` is installed. `/team` now creates/revokes seven-day, email-bound private invitations, and `/join` supports staff signup/signin and verified-email activation. Links are shared manually; no automated invitation mail is sent. Activation is transactional and cannot move an existing identity out of another business. See [staff onboarding instructions](STAFF_ONBOARDING.md) for operation, verification and release gates. All eleven new product tables have RLS; all fourteen operational RPCs are service-role-only.

### Team administration and safe menu edits

Migrations `018_service_menu_revision.sql` and `019_team_roles.sql` are installed and verified on the configured Supabase project. Existing counts remain 4 organisations, 18 profiles and 5 locations. Both migrations were validated with rollback-only fixtures before installation, then tested again afterward. All ten new tables have RLS enabled; all eleven operational RPCs deny anonymous/authenticated execution and allow the service role only.

- `/team` provides an owner-only existing member directory, location-specific role assignment and recent change history. Directory records are not proof of login accounts. Staff activation now uses the separate email-bound invitation workflow described above.
- Role replacement is transactional and audited. The owner cannot be reassigned through this function, and it rejects foreign members, foreign locations, foreign roles and protected role names. Repeating the same assignment does not create duplicate memberships or audit events.
- Some legacy permission checks merge roles across an organisation. A location assignment does **not** currently guarantee location-only isolation on every legacy API. Complete the permission-scope audit before selling location-restricted staff access.
- Staff listing now verifies a supplied location's account ownership before querying worker personal details. Accounts with no locations return an empty list without a worker query.
- Every service-menu update increments a database revision, including serving deductions and cancellation restoration. Staff edits must match the revision originally opened in the editor. A concurrent guest order causes a 409 conflict rather than letting a stale restock overwrite its deduction. Refresh and reopen the item before retrying.
- Repeat team rollback checks with `node scripts/supabase-products.mjs --test-team-rollback --project=axhuylprunsmngrmknwp`. Repeat operational rollback checks with `--test-rollback`. No test profiles or memberships are retained.

`server/tests/platform.integration.sql` is an **isolated-database fixture**. Never run it on Supabase or an existing app database: it creates roles and simplified base tables. It has not been executed yet. Live-project tests must instead create labelled test-only entities and use rollback-scoped transactional checks. Existing broad integration tests are not approved for real-user data because some mutate/delete records.

Before selling:

1. Migrations and rollback-scoped database checks are complete with trusted TLS. Complete concurrent stock/order replay and browser/API acceptance tests.
2. Exercise real signup, email confirmation, recovery, staff invitations, role reassignment and tenant isolation. Existing authentication is reused; complete user-management lifecycle QA is outstanding.
3. Harden legacy mess/restaurant public ordering transactions, variants/modifiers, payment state changes and idempotency. Subscription enforcement is presently scoped to subscriber/attendance/billing, restaurant staff routes and new room-service routes; legacy public/POS/shared mutations still need auditing and consistent entitlement checks.
4. Finish mess meal reservations, cutoff rules, redemption and subscription limits. Existing attendance alone is not that workflow.
5. Verify Razorpay test-mode renewals, failed charges, duplicates, cancellation, lost checkout responses and reconciliation. Failed uncertain subscription creation is blocked from blind retry. Plan changes and cancelled-subscription reactivation need a support/migration workflow before self-service selling.
6. Add backup/restore drills, monitoring, exports, retention/privacy policies, tax/accounting review, accessibility and physical device QA. Do not call this production-ready yet.
