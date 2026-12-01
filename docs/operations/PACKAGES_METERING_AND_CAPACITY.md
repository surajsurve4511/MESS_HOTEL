# Packages, Metering, Capacity, and Plan Change Boundaries

**Scope:** IMP-09 / SUB-07 / SUB-08 / SUB-09 / ACC-12 / DEC-03 / DEC-04 / DEC-11  
**Authority:** Migration `051_packages_metering_and_capacity_guards.sql`, `packages/product-catalogue`, `apps/api/src/platform/subscriptions/billing.routes.js`, `apps/api/src/platform/locations/locations.routes.js`, `apps/api/src/products/restaurant/staff.routes.js`, `public.get_organization_product_capacity()`, `public.get_organization_allowed_locations()`, `public.get_organization_active_member_count()`, `public.get_organization_active_table_count()`, `public.guard_location_capacity()`, `public.restaurant_add_table()`, `public.guard_occupied_table_disable()`, `public.guard_occupied_room_disable()`, `public.create_fixed_member_contract()`, `public.preview_plan_change()`.

---

## 1. Architectural Scope & Core Invariants

HospitalityOS enforces strict, versioned package terms and server-side capacity boundaries. Subscriptions and resource quotas are evaluated atomically at the database level to prevent oversubscription, concurrent slot races, and inconsistent downgrades.

### Core Invariants:

1. **Versioned Packages & Integer Paise Pricing (SUB-07 / SUB-09)**:
   - Every product has immutable plan terms in `@hospitalityos/product-catalogue`:
     - **MessMaster (`mess`)**: Unit = member. Starter: 150 members, 1 location, ₹999/mo (99,900 paise). Pro: 500 members, 3 locations, ₹2,499/mo (249,900 paise).
     - **DineMaster (`restaurant`)**: Unit = table. Starter: 30 tables, 1 location, ₹1,499/mo (149,900 paise). Pro: 100 tables, 3 locations, ₹3,499/mo (349,900 paise).
     - **StayServe (`room_service`)**: Unit = room. Starter: 30 rooms, 1 location, ₹1,999/mo (199,900 paise). Pro: 100 rooms, 3 locations, ₹4,999/mo (499,900 paise).
   - All monetary amounts are handled strictly as integer paise. Fractional currency and float math are prohibited.

2. **Race-Safe Atomic Final-Slot Allocation (SUB-08 / ACC-12)**:
   - Resource creations lock the parent `public.organizations` row `FOR UPDATE` before checking current count against purchased plan capacity.
   - When two requests race concurrently for the final available capacity slot (e.g. member 150/150 or table 30/30), database row-level locking serializes evaluation.
   - Exactly one request succeeds; the other is rejected with `MEMBER_CAPACITY_EXCEEDED` or `TABLE_CAPACITY_EXCEEDED` (HTTP 409).

3. **Explicit Count Definitions (SUB-09)**:
   - **Active Members**: Count of distinct `subscriber_id`s with a fixed contract where `ends_on >= CURRENT_DATE`, having either `credit_approved_by IS NOT NULL` or invoice `status = 'paid'`, and lacking an active cancellation record in `member_contract_cancellations` (`effective_on <= CURRENT_DATE`).
     - **Temporary Leaves**: Members on temporary absence/leave continue to count towards capacity (SUB-09).
     - **Expired / Inactive**: Expired contracts (`ends_on < CURRENT_DATE`) or unpaid unapproved contracts do not count.
   - **Active Tables**: Count of enabled operating tables where `is_active = true` and `deleted_at IS NULL`.
   - **Active Locations**: Count of operating messes where `deleted_at IS NULL` and `lifecycle_state <> 'archived'`. Archiving a location frees up location quota.

4. **Occupied Resource Guard on Disabling / Deleting (SUB-09)**:
   - Disabling or deleting an active resource to evade capacity limits is rejected by database triggers:
     - A restaurant table marked `status = 'occupied'` or having active unfulfilled orders cannot be disabled or deleted (`TABLE_OCCUPIED_CANNOT_DISABLE`).
     - A hotel room with an active checked-in guest stay cannot be disabled or deleted (`ROOM_OCCUPIED_CANNOT_DISABLE`).
   - Only after an occupied resource is settled (bill settled, orders completed, guest checked out) can it be disabled or deleted to free quota.

5. **Plan Downgrade Resolution & Cycle-End Execution (SUB-07 / SUB-08 / ACC-12)**:
   - Plan downgrades are blocked if current active usage exceeds the target plan capacity (`CURRENT_USAGE_EXCEEDS_CAPACITY`) or if active locations exceed the target limit (`LOCATION_COUNT_EXCEEDS_CAPACITY`).
   - Downgrades require merchant resolution of excess active resources prior to plan change execution.
   - Downgrades become effective at the end of the current billing cycle (`effectiveAt: 'cycle_end'`).
   - Upgrades take effect immediately (`effectiveAt: 'immediate'`).
   - No proration or refund formula is invented without commercial approval (DEC-04 / DEC-11).

---

## 2. Capacity Guard Matrix

| Product | Plan | Quota Unit | Allowed Capacity | Allowed Locations | Monthly Paise | Over-Quota Error Code |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `mess` | `starter` | Members | 150 | 1 | 99,900 | `MEMBER_CAPACITY_EXCEEDED` |
| `mess` | `pro` | Members | 500 | 3 | 249,900 | `MEMBER_CAPACITY_EXCEEDED` |
| `restaurant` | `starter` | Tables | 30 | 1 | 149,900 | `TABLE_CAPACITY_EXCEEDED` |
| `restaurant` | `pro` | Tables | 100 | 3 | 349,900 | `TABLE_CAPACITY_EXCEEDED` |
| `room_service` | `starter` | Rooms | 30 | 1 | 199,900 | `ROOM_LIMIT` |
| `room_service` | `pro` | Rooms | 100 | 3 | 499,900 | `ROOM_LIMIT` |
| *Any* | *Starter* | Locations | N/A | 1 | N/A | `LOCATION_CAPACITY_EXCEEDED` |
| *Any* | *Pro* | Locations | N/A | 3 | N/A | `LOCATION_CAPACITY_EXCEEDED` |

---

## 3. Plan Change Preview & Resolution Workflow

```
[ Merchant Owner Requests Plan Change Preview ]
                     │
                     ├── POST /api/billing/plan-change-preview { productId, targetPlan }
                     ▼
[ RPC public.preview_plan_change(p_org, p_product, p_target_plan) ]
                     │
        ┌────────────┴────────────┐
        ▼                         ▼
   [ Upgrade ]               [ Downgrade ]
        │                         │
        │ Check: Usage > Target Capacity?
        │ Check: Locations > Target Locations?
        │                         │
        │             ┌───────────┴───────────┐
        │             ▼                       ▼
        │        [ Exceeded ]            [ Satisfied ]
        │             │                       │
        │      allowed: false           allowed: true
        │      blockingCode:            isDowngrade: true
        │      'CURRENT_USAGE_...       effectiveAt: 'cycle_end'
        │      resolutionRequired:      targetMonthlyPaise: ...
        │      "Resolve excess..."            │
        ▼                                     ▼
allowed: true                           [ Schedule Change at Cycle End ]
isDowngrade: false
effectiveAt: 'immediate'
targetMonthlyPaise: ...
```

---

## 4. Verification Evidence

- **Native PostgreSQL Verification Suite**: `scripts/test-packages-metering-db.mjs`
  - 35 automated database-level assertions passing:
    - Location capacity trigger blocking second location on Starter plan (`LOCATION_CAPACITY_EXCEEDED`).
    - Pro upgrade unlocking 3 locations, blocking 4th location.
    - Archiving a location freeing slot for new location creation.
    - Table capacity guard allocating exactly 30 tables and blocking 31st table with `TABLE_CAPACITY_EXCEEDED`.
    - Occupied table guard rejecting disabling/deleting table with status `occupied` or active unfulfilled orders (`TABLE_OCCUPIED_CANNOT_DISABLE`).
    - Occupied room guard rejecting soft-deletion while guest is checked in (`ROOM_OCCUPIED_CANNOT_DISABLE`).
    - Member counting verifying paid contracts and temporary leave contracts count, while expired and unpaid contracts do not.
    - Allocation of 150 members and rejection of 151st member on Starter plan (`MEMBER_CAPACITY_EXCEEDED`).
    - Plan change preview blocking downgrade with 151 members (`CURRENT_USAGE_EXCEEDS_CAPACITY`).
    - Plan change preview blocking downgrade with 3 locations (`LOCATION_COUNT_EXCEEDS_CAPACITY`).
    - Plan change preview approving downgrade after resource resolution with `effectiveAt: 'cycle_end'` and `targetMonthlyPaise: 99900`.
    - Immediate upgrade approval with `effectiveAt: 'immediate'`.
- **API Unit Test Suite**: `apps/api/src/tests/packagesMetering.unit.test.js`
  - 5 tests verifying versioned catalogue terms, integer paise, capacity bounds, temporary leave inclusion, and downgrade preview boundaries.
- **Full API Regression**: 50 test files, 1,254 tests passing.
