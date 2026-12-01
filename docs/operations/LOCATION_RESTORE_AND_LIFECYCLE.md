# Location Restore and Lifecycle: Operating Scope and Invariants

**Scope:** IMP-05 / PLT-07 / PLT-08 / PLT-09 / ACC-03 / ACC-07  
**Authority:** Migration `047_location_restore_lifecycle.sql`, `protect_location_lifecycle()`, `restore_archived_location()`, `archive_fixed_location()`, `fixed_location_closeout()`.

---

## 1. Lifecycle State Machine

HospitalityOS locations advance through a strict, audited state machine:

```
[ active ] ──(begin_location_closing)──> [ closing ] ──(archive_fixed_location)──> [ archived ]
    ▲                                                                                       │
    └──────────────────────(restore_archived_location)──────────────────────────────────────┘
```

### State Definitions
1. **`active`**: Normal operations across licensed products. New commitments (subscribers, orders, stays, reservations) allowed.
2. **`closing`**: Location is closing for business. Commitment guards (`guard_location_commitment`) strictly deny all new subscribers, orders, stays, or table sessions. Only existing obligations can be completed, cancelled, or settled.
3. **`archived`**: Location is shut down. Operational access is blocked (`is_active = false`). Direct updates to `messes` are rejected by `protect_location_lifecycle()`. Guest tokens are rotated and active table sessions invalidated.
4. **`restored (reopened active)`**: Location operational availability is restored (`lifecycle_state = 'active'`, `is_active = true`). Closing markers (`closing_at`, `closing_by`, `closing_event_id`) are cleared.

---

## 2. Invariants & Guardrails

### A. Non-Resurrection Invariant (Safety First)
Restoring an archived location **restores operational availability ONLY**.
- It **NEVER** resurrects cancelled member contracts (`member_fixed_contracts`, `subscribers`).
- It **NEVER** resurrects checked-out hotel stays (`hotel_stays`).
- It **NEVER** resurrects revoked guest tokens or expired table sessions.
- It **NEVER** restores revoked staff roles (`user_mess_roles`). Staff must be explicitly re-assigned by the owner.

### B. Obligation Blocking Prior to Archival
An active or closing location cannot be archived while unresolved obligations exist. `fixed_location_closeout` audits 17 distinct obligation counters:
- Active subscribers / fixed contracts
- Member credit balances
- Invoice balances / unpaid liabilities
- Open POS and restaurant orders, unsettled tabs
- Active table sessions, active hotel stays, open room folios
- Open service orders, table reservations, pending dispatches, inventory balances
- Staff assignments and pending staff invitations

### C. Direct Actionable Resolution Links
The workspace UI (`ClosureChecklistPanel.tsx`, `LocationArchiveControls.tsx`) links each non-zero blocker directly to its resolution workspace:
- Active members → `/mess/members`
- Member credits / Invoice balances → `/mess/dues`
- Open restaurant orders / unpaid orders → `/restaurant/orders`
- Unsettled tabs → `/restaurant/tabs`
- Active table sessions → `/restaurant/tables`
- Active stays / open folios → `/room-service/rooms` & `/room-service/folios`

### D. Owner Authority & Recent MFA Assurance
Both archival and restoration operations:
- Require the calling actor to be the verified organization owner (`requireLocationOwner` & DB row lock on `organizations.owner_id`).
- Require transaction-time MFA assurance within the privileged window (`requireRecentMfa`, AAL2 TOTP / WebAuthn).
- Require a client-generated UUID idempotency key (`request_key`) and an audit reason (5–500 characters).

### E. Idempotency & Audit Receipts
- All archival operations record an immutable receipt in `public.location_archive_receipts`.
- All restoration operations record an immutable receipt in `public.location_restore_receipts`.
- Mutating or deleting receipts is prevented at the database engine level via `reject_receipt_mutation()` triggers.
- Replaying a request with the exact same request key returns the stored receipt with `replayed: true`.
- Calling with an existing key but conflicting parameters raises `IDEMPOTENCY_CONFLICT`.

---

## 3. Database RPC Reference

### `restore_archived_location`
```sql
FUNCTION public.restore_archived_location(
    p_org UUID,
    p_actor UUID,
    p_mess UUID,
    p_key UUID,
    p_reason TEXT
) RETURNS JSONB
```
- **Preconditions**:
  - `p_org` has `owner_id = p_actor` and `approval_status = 'active'`.
  - `p_mess` exists, belongs to `p_org`, and has `lifecycle_state = 'archived'`.
  - `p_key` is a valid UUID, `p_reason` length between 5 and 500 characters.
- **Operations**:
  - Enforces idempotency via `public.location_restore_receipts(org_id, request_key)`.
  - Records lifecycle transition event in `public.location_lifecycle_events` (`from_state = 'archived'`, `to_state = 'active'`).
  - Inserts immutable receipt in `public.location_restore_receipts`.
  - Updates `public.messes` setting `lifecycle_state = 'active'`, `is_active = true`, clearing `closing_at`, `closing_by`, `closing_event_id`.
  - Fires trigger `protect_location_lifecycle()` which permits the transition because a valid restore receipt was created.

---

## 4. Verification Evidence

1. **Native PostgreSQL Integration Suite:**
   - Command: `npm run test:location-lifecycle-db` (`scripts/test-location-lifecycle-db.mjs`)
   - Assertions: 34 assertions verifying active → closing → blocker detection → access resolution → archive → trigger protection → safe restore → idempotency replay → conflict rejection → non-resurrection of cancelled contracts / revoked roles.
2. **API Routing & Security Suite:**
   - Command: `npx vitest run src/tests/locationRestore.unit.test.js` (7 tests)
   - Verified: Owner authority, MFA assurance enforcement, Zod parameter validation, `restore_archived_location` RPC wiring, `LOCATION_NOT_ARCHIVED` 409 mapping, `IDEMPOTENCY_CONFLICT` 409 mapping, and 503 error handling.
3. **Workspace Component Tests:**
   - Command: `npx vitest run src/platform/locations/ClosureChecklistPanel.unit.test.tsx` (6 tests)
   - Verified: Blocker counter display, actionable navigation links, and archive/restore button states.
