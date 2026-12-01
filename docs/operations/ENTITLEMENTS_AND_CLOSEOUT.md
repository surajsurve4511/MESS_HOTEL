# Product Entitlements, Trial Lifecycle, Expiry and Obligation Closeout

**Scope:** IMP-07 / SUB-01 / SUB-02 / SUB-05 / SUB-11 / DEC-03 / DEC-04 / DEC-05 / ACC-06 / ACC-09 / ACC-11  
**Authority:** Migration `049_entitlements_and_closeout_lifecycle.sql`, `@hospitalityos/contracts/entitlements`, `public.product_trial_grants`, `public.start_product_trial()`, `public.check_product_entitlement()`, `record_member_collection()`, `issue_member_credit_note()`, `member_refund_authority()`.

---

## 1. Architectural Scope & Invariants

HospitalityOS enforces commercial and regulatory boundaries across product lifecycles through authoritative server-side entitlement derivation. Client-supplied timestamps, prices, or browser session claims are never trusted for entitlement authorization.

### Core Invariants:
1. **Existing-Obligation Closeout Invariant (SUB-05 / DEC-05 / ACC-09 / ACC-11)**:
   - When a product subscription lapses, expires, fails renewal, or completes cancellation, the business retains read access to historical records and is **never blocked from resolving pre-existing legal and commercial obligations**:
     - Settling pre-existing unpaid invoices via member collections (`record_member_collection`).
     - Processing refunds on pre-existing cancelled contracts (`member_refund_authority` / `transition_member_refund`).
     - Issuing fee adjustments or credit notes on pre-existing contracts (`issue_member_credit_note`).
     - Settling restaurant bills, closing guest folios, and archiving locations.
   - However, businesses are **strictly prevented from creating new commitments**:
     - Creating new members or subscriptions.
     - Creating new fixed contracts or renewals (`create_fixed_member_contract`).
     - Accepting new table orders or guest room-service orders.
     - Serving public ordering menus.
2. **Security Suspension vs. Commercial Expiry Distinction (SUB-01 / DEC-05)**:
   - Security suspension (`organizations.approval_status = 'suspended'`) represents an administrative intervention (e.g. fraud, security incident, terms violation).
   - Under security suspension, **all operational access (both reads and writes, including closeout)** is denied immediately (`403 BUSINESS_SUSPENDED` / `COLLECTION_ACCESS_DENIED`). Only platform owners via audited support grants (`public.support_access_grants`) can perform assisted resolution.
   - Commercial expiration, by contrast, maintains read-only historical visibility and permits obligation closeout, blocking only new commitments with `402 PRODUCT_EXPIRED` or `402 TRIAL_EXPIRED`.
3. **One-Time Trial Identity & Immutability (SUB-02 / DEC-03 / ACC-06)**:
   - Trials are granted strictly once per product per organization for 14 calendar days (`trialDays: 14`).
   - Every trial grant is recorded in the append-only `public.product_trial_grants` table protected by a PostgreSQL trigger (`reject_trial_grant_mutation`) that rejects any `UPDATE`, `DELETE`, or `TRUNCATE`.
   - Repeated trial activation attempts fail immediately with `409 TRIAL_ALREADY_USED`.
4. **Renewal Grace Boundary (SUB-05 / DEC-04)**:
   - The proposed 72-hour renewal grace period remains unapproved under DEC-04. Zero grace period is granted by default; a failed renewal or expired period immediately transitions to `renewal_failed` or `period_expired`.

---

## 2. Entitlement State Machine

The authoritative state is evaluated deterministically by `@hospitalityos/contracts/entitlements` and mirrored in PostgreSQL via `public.check_product_entitlement`:

```
                           [ Organization Status ]
                                    │
               ┌────────────────────┼────────────────────┐
               ▼                    ▼                    ▼
          'suspended'          'rejected'       'pending_approval'
               │                    │                    │
          [ suspended ]        [ rejected ]    [ pending_approval ]
        (denies all ops)     (denies all ops)    (denies all ops)
               │
               ▼ ('active')
       [ Product Subscriptions Table ]
               │
               ├── (no record) ───────────────────────► [ unactivated ]
               │
               ├── ('trialing') ───┬── (now < trial_end) ──► [ trial_active ]
               │                   └── (now >= trial_end) ─► [ trial_expired ]
               │
               ├── ('active') ─────┬── (cancel_at_period_end = true) ─┬── (now < period_end) ──► [ cancelled_pending_end ]
               │                   │                                  └── (now >= period_end) ─► [ cancelled_effective ]
               │                   ├── (now < period_end) ─────────────────────────────────────► [ active ]
               │                   └── (now >= period_end) ────────────────────────────────────► [ period_expired ]
               │
               └── ('past_due') ───────────────────────────────────────────────────────────────► [ renewal_failed ]
```

---

## 3. Capability Matrix by State

| State | `canReadHistory` | `canCloseoutObligations` | `canCreateCommitments` | HTTP Status / Code |
| :--- | :---: | :---: | :---: | :--- |
| `active` | Yes | Yes | Yes | `200 OK` |
| `trial_active` | Yes | Yes | Yes | `200 OK` |
| `cancelled_pending_end` | Yes | Yes | Yes | `200 OK` |
| `trial_expired` | Yes | Yes | **No** | `402 TRIAL_EXPIRED` |
| `renewal_failed` | Yes | Yes | **No** | `402 RENEWAL_FAILED` |
| `period_expired` | Yes | Yes | **No** | `402 PRODUCT_EXPIRED` |
| `cancelled_effective` | Yes | Yes | **No** | `402 PRODUCT_EXPIRED` |
| `unactivated` | No | No | **No** | `403 PRODUCT_NOT_ACTIVATED` |
| `suspended` | **No** | **No** | **No** | `403 BUSINESS_SUSPENDED` |
| `rejected` | **No** | **No** | **No** | `403 BUSINESS_REJECTED` |
| `pending_approval` | **No** | **No** | **No** | `403 BUSINESS_PENDING_APPROVAL` |

---

## 4. Database Schema & RPC Authority

### A. Immutable Trial Grants (`public.product_trial_grants`)
```sql
CREATE TABLE IF NOT EXISTS public.product_trial_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  product_id TEXT NOT NULL,
  granted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  trial_days INTEGER NOT NULL DEFAULT 14,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT product_trial_grants_org_product_uniq UNIQUE (organization_id, product_id)
);
```
Enforced with an immutable trigger:
```sql
CREATE OR REPLACE FUNCTION public.reject_trial_grant_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'TRIAL_GRANT_IMMUTABLE: trial grant records cannot be modified or deleted'
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
```

### B. Trial Activation RPC (`public.start_product_trial`)
- Requires `organizations.approval_status = 'active'`. Suspended organizations receive `BUSINESS_SUSPENDED`; unapproved organizations receive `ORG_NOT_ACTIVE`.
- Checks both `product_subscriptions.trial_started_at` and `product_trial_grants` to verify the organization has never previously trialed the product (`TRIAL_ALREADY_USED`).
- Atomically records the trial in `product_trial_grants` and upserts `product_subscriptions` to status `'trialing'`.

### C. Closeout-Safe Mutating Procedures
Each core mutation RPC inspects organization and subscription status to distinguish closeout actions on existing records from creation of new obligations:
1. `record_member_collection(p_organization_id, p_mess_id, p_payload, p_actor_id)`:
   - Validates `organizations.approval_status = 'active'`.
   - Resolves target `invoice_id`. If the invoice was issued during active service, payment collection succeeds even after subscription expiry (`isCloseout: true`).
2. `issue_member_credit_note(p_organization_id, p_mess_id, p_payload, p_actor_id)`:
   - Validates `organizations.approval_status = 'active'`.
   - Allows issuing fee credit adjustments on pre-existing cancelled contracts after product expiry.
3. `member_refund_authority(p_organization_id, p_mess_id, p_contract_id, p_actor_id)`:
   - Validates `organizations.approval_status = 'active'`.
   - Authorizes completing refunds on pre-existing contracts after product expiry.

---

## 5. API Middleware Authority (`requireProduct`)

The Express API middleware in `apps/api/src/platform/subscriptions/products.js` enforces capability checks:

```javascript
export function requireProduct(productId, { isCloseout = false } = {}) {
  return async (req, res, next) => {
    // 1. Check organization security approval status
    if (req.user?.approval_status && req.user.approval_status !== 'active') {
      const code = req.user.approval_status === 'suspended' ? 'BUSINESS_SUSPENDED' :
                   req.user.approval_status === 'rejected' ? 'BUSINESS_REJECTED' :
                   'BUSINESS_PENDING_APPROVAL';
      return res.status(403).json({ error: code });
    }

    // 2. Evaluate authoritative entitlement
    const entitlement = evaluateProductEntitlement({
      productId,
      subscription: req.productSubscriptions?.[productId],
      orgApprovalStatus: req.user?.approval_status,
      now: Date.now()
    });

    // 3. GET requests permitted if history is readable
    if (req.method === 'GET' && entitlement.capabilities.canReadHistory) {
      return next();
    }

    // 4. Closeout mutations permitted if closeout allowed
    if (isCloseout && entitlement.capabilities.canCloseoutObligations) {
      return next();
    }

    // 5. Commercial mutations require active commitments capability
    if (!entitlement.capabilities.canCreateCommitments) {
      const statusCode = entitlement.state === 'trial_expired' ||
                         entitlement.state === 'period_expired' ||
                         entitlement.state === 'renewal_failed' ||
                         entitlement.state === 'cancelled_effective' ? 402 : 403;
      return res.status(statusCode).json({
        error: entitlement.state.toUpperCase(),
        entitlement
      });
    }

    next();
  };
}
```

---

## 6. Verification and Automated Evidence

1. **Shared Entitlement Contracts Unit Tests (`apps/api/src/tests/entitlements.unit.test.js`)**:
   - 17 tests verifying client date tampering rejection, one-time trial boundaries, zero-grace defaults, boundary timestamps, cancellation states, and history vs. closeout vs. new commitment permissions.
2. **Product Subscriptions Routes Unit Tests (`apps/api/src/tests/productRoutes.unit.test.js`)**:
   - 23 tests verifying trial endpoints, subscription enrichment, and security approval status enforcement.
3. **Native PostgreSQL Integration Suite (`scripts/test-entitlements-db.mjs`)**:
   - 22 assertions in isolated PostgreSQL:
     - Scenario 1: One-time trial activation, duplicate denial (`TRIAL_ALREADY_USED`), and trigger immutability (`TRIAL_GRANT_IMMUTABLE`).
     - Scenario 2: Expiry closeout allowing invoice collection and credit notes on pre-existing records, while rejecting new contracts (`PRODUCT_INACTIVE`).
     - Scenario 3: Security suspension strictly denying collections (`COLLECTION_ACCESS_DENIED`), credit notes (`CREDIT_ACCESS_DENIED`), and refunds (`REFUND_ACCESS_DENIED`).
     - Scenario 4: SQL helper `check_product_entitlement()` projecting identical state flags in the database engine.
