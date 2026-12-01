# SaaS Payment Lifecycle, Reconciliation, and Mode Isolation

**Scope:** IMP-08 / SUB-03 / SUB-04 / SUB-06 / SUB-10 / INT-04 / ACC-09 / ACC-10 / ACC-11 / ACC-26 / DEC-03 / DEC-04 / DEC-05 / DEC-11  
**Authority:** Migration `050_saas_payment_reconciliation_and_mode_isolation.sql`, `apps/api/src/platform/subscriptions/billing.routes.js`, `apps/api/src/platform/subscriptions/paymentSecurity.js`, `public.saas_invoices`, `public.saas_subscription_orders`, `public.product_subscriptions`, `public.product_payment_events`, `public.claim_product_checkout()`, `public.apply_product_payment_event()`.

---

## 1. Architectural Scope & Core Invariants

HospitalityOS implements rigorous, auditable, and mode-isolated billing for platform software-as-a-service (SaaS) subscriptions, keeping platform revenues strictly separate from merchant dining/guest collections.

### Core Invariants:

1. **Exact Plan Mapping & Captured-Charge Proof (SUB-03 / ACC-09)**:
   - Checkout prices and billing intervals are dictated strictly by server catalogue configuration (`@hospitalityos/product-catalogue`).
   - Client authorization or signed callback verification alone **never grants paid access** (`activation: 'awaiting_charge_webhook'`).
   - Paid entitlement requires verified captured charge evidence matching the specific customer, subscription, plan amount in integer paise, currency (`INR`), and billing period.
2. **Strict Test / Live Mode Isolation (SUB-10 / INT-04 / ACC-09)**:
   - Stored subscriptions, outbound checkout orders, webhook events, and entitlement records maintain an explicit `mode` field (`'test'` or `'live'`).
   - Mode is derived from server key material (`rzp_test_...` vs `rzp_live_...`).
   - Mode isolation is enforced at the database level:
     - A test webhook delivered to a live subscription throws `TEST_EVENT_CANNOT_ACTIVATE_LIVE` and leaves the subscription unactivated.
     - A live webhook delivered to a test subscription throws `MODE_MISMATCH`.
     - Active subscriptions cannot switch modes without explicit administrative support (`MODE_SWITCH_FORBIDDEN`).
3. **Deduplication & Reordered Event Protection (SUB-04 / ACC-10)**:
   - Every signed provider webhook is durably recorded in `payment_events_inbox` and processed with leased worker executions (`claim_payment_webhooks`).
   - Duplicate deliveries return `duplicate: true` idempotently without creating duplicate SaaS invoices or extending subscription periods twice.
   - Older failure events (e.g. `subscription.halted` with an earlier timestamp) are recorded for audit but cannot roll back a newer active paid state or invalidate an active `current_period_end`.
4. **Three-State Cancellation Lifecycle (SUB-06 / ACC-11)**:
   - Cancellation transitions through three explicit states:
     - **Requested**: User clicks cancel; recorded in `cancellation_requested_at`.
     - **Provider Confirmed**: Razorpay confirms cycle-end cancellation; recorded in `cancellation_confirmed_at` with `cancel_at_period_end = true`.
     - **Effective**: Current paid period end is reached; recorded in `cancellation_effective_at`.
   - Before `cancellation_effective_at`, full operational capabilities are preserved (`cancelled_pending_end`).
   - After `cancellation_effective_at`, obligation closeouts are allowed, but new commitments are blocked (`cancelled_effective`).
5. **Fresh Purchase on Cancelled Restart (SUB-06)**:
   - Restarting a cancelled or expired subscription requires an explicit new approved checkout flow.
   - Reusing an invalid or cancelled provider object is prohibited.
   - Calling `claim_product_checkout` on a cancelled subscription archives the previous provider ID into `previous_provider_subscription_ids`, resets `provider_subscription_id = NULL`, increments `restart_count`, and creates a fresh checkout claim.
6. **Commercial Ledger Separation (SUB-10 / ACC-26)**:
   - SaaS subscription invoices are stored in `public.saas_invoices`, strictly separate from merchant member collections (`member_collection_requests`), restaurant bills (`restaurant_bills`), and room folios (`stay_folios`).
   - Merchant diner/guest collections and platform SaaS revenues never share tables, accounts, or ledger sequences.
7. **Outbound Idempotency & Reconcile View (SUB-04 / INT-04)**:
   - Outbound checkout creation intents are persisted in `public.saas_subscription_orders` with a unique `claim_id` prior to external network calls.
   - Timeouts before or after provider acknowledgement are reconciled against the claim ID before retry, preventing duplicate provider subscriptions.

---

## 2. Cancellation and Restart Lifecycle

```
[ Active Subscription ]
         │
         ├── POST /api/billing/cancel
         ▼
[ cancellation_requested_at recorded ]
         │
         ├── Razorpay subscriptions.cancel(id, cancel_at_cycle_end=true)
         ▼
[ cancellation_confirmed_at recorded ]
[ cancel_at_period_end = true ]
[ state = cancelled_pending_end ] (Full Operational Access)
         │
         ├── Clock reaches current_period_end
         ▼
[ cancellation_effective_at reached ]
[ state = cancelled_effective ] (Closeout Only, 402 on New Orders)
         │
         ├── POST /api/billing/subscriptions (Restart)
         ▼
[ claim_product_checkout archives old provider ID ]
[ restart_count incremented, provider_subscription_id = NULL ]
[ Fresh Checkout Claim & Subscription Created ]
```

---

## 3. Database Schema & RPC Authority

### A. Dedicated SaaS Invoices (`public.saas_invoices`)
```sql
CREATE TABLE IF NOT EXISTS public.saas_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id),
  subscription_id UUID NOT NULL REFERENCES public.product_subscriptions(id),
  provider_invoice_id TEXT UNIQUE,
  provider_payment_id TEXT UNIQUE,
  invoice_number TEXT NOT NULL,
  billing_reason TEXT NOT NULL DEFAULT 'subscription_cycle',
  product_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'refunded', 'partially_refunded', 'void')),
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  paid_at TIMESTAMPTZ,
  mode TEXT NOT NULL DEFAULT 'test' CHECK (mode IN ('test', 'live')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
```

### B. Outbound Subscription Orders (`public.saas_subscription_orders`)
```sql
CREATE TABLE IF NOT EXISTS public.saas_subscription_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id),
  product_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  claim_id UUID NOT NULL UNIQUE,
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'created', 'reconciled', 'failed', 'cancelled')),
  provider_subscription_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
```

### C. `claim_product_checkout` with Mode & Restart
- Accepts `(p_org_id, p_product_id, p_plan_id, p_claim, p_mode)`.
- Validates `p_mode IN ('test', 'live')`.
- Rejects mode changes on active subscriptions with `MODE_SWITCH_FORBIDDEN`.
- When previous subscription is cancelled and period ended, resets provider link and archives old ID to `previous_provider_subscription_ids`.

### D. `apply_product_payment_event` with Mode Isolation & Invoicing
- Validates `subscription.mode = p_mode`. Rejects test webhooks on live subscriptions with `TEST_EVENT_CANNOT_ACTIVATE_LIVE`.
- Deduplicates using `ON CONFLICT (provider_event_id) DO NOTHING`.
- On `subscription.charged`, creates an immutable `saas_invoices` record and updates `current_period_end = GREATEST(current_period_end, p_period_end)`.
- Protects active status against out-of-order stale failure events.

---

## 4. API Endpoints

| Route | Method | Authority | Description |
|---|---|---|---|
| `/api/billing/subscriptions` | POST | Owner + Active Org + Release Guard | Claims checkout with mode, creates order intent, creates/fetches provider subscription |
| `/api/billing/verify` | POST | Owner | Validates signature and mode; returns awaiting charge webhook status |
| `/api/billing/cancel` | POST | Owner | 3-state cancellation (requested → provider confirmed → effective at cycle end) |
| `/api/billing/webhook` | POST | Public (Signed HMAC-SHA256) | Raw-byte verified inbox ingestion and background worker processing |
| `/api/billing/invoices` | GET | Authenticated Org Member | Returns paginated list of SaaS invoices for the organization |
| `/api/billing/invoices/:id` | GET | Authenticated Org Member | Returns single SaaS invoice |
| `/api/billing/reconciliation` | GET | Owner | Returns reconciliation dashboard: modes, cancellation states, pending orders |

---

## 5. Automated Evidence & Verification Register

1. **Payment Security & Webhook Unit Tests (`apps/api/src/tests/saasPayments.unit.test.js`)**:
   - 10 unit tests:
     - `detectProviderMode` distinguishes test and live keys strictly.
     - `validCapturedPayment` requires captured status, INR, exact amount, and 0 refunds (authorization alone rejected).
     - `validProviderPlan` requires monthly INR interval 1 matching catalogue tier.
     - `validProviderInvoice` validates subscription, payment, currency, amount, and paid status.
     - `validSignature` verifies HMAC-SHA256 timing-safely and rejects tamper.
     - `verifyInboxEvent` enforces mode isolation, rejecting test events on live subscriptions.
     - `verifyInboxEvent` extracts periodEnd, invoiceId, and mode on `subscription.charged`.
     - `verifyInboxEvent` rejects unlinked provider invoices.
2. **Native PostgreSQL Integration Suite (`scripts/test-saas-payments-db.mjs` / `npm run test:saas-payments-db`)**:
   - 27 native assertions:
     - Scenario 1: `claim_product_checkout` mode initialization and mode switch rejection (`MODE_SWITCH_FORBIDDEN`).
     - Scenario 2: `apply_product_payment_event` mode isolation (`TEST_EVENT_CANNOT_ACTIVATE_LIVE` and `MODE_MISMATCH`).
     - Scenario 3: Payment capture, period extension, and dedicated `saas_invoices` row generation.
     - Scenario 4: Deduplication (`duplicate: true`) and reordered failure event immunity.
     - Scenario 5: Three-state cancellation tracking (`requested_at`, `confirmed_at`, `effective_at`).
     - Scenario 6: Restarting cancelled subscriptions requires fresh purchase (clearing old provider ID, archiving history, incrementing restart count).
     - Scenario 7: Commercial ledger separation between `saas_invoices` and merchant collections.
