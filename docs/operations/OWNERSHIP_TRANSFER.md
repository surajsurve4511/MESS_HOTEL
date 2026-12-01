# Ownership transfer, role revocation and sole-owner protection

Antigravity, 23 November 2026. IMP-02 slice for IAM-03/IAM-04/ACC-05. Read the [execution record](../implementation/PROGRESS.md) and [team HTTP contract](../api/staff.openapi.json). This is partial API/SQL evidence, not complete role, direct-DB, realtime or paid-production acceptance.

## What was implemented

### 1. Ownership transfer (`POST /api/team/transfer-ownership`)

Transfers business ownership to an existing staff member. Requirements:
- Current owner must initiate (verified via `organizations.owner_id`)
- Recent MFA required (same 15–60 minute window as other sensitive actions)
- New owner must be an existing profile in the same organization
- New owner must hold at least one operating role (not subscriber/member/customer) at any location
- Cannot transfer to self
- Atomically updates `organizations.owner_id` in a single transaction
- Audit trail recorded in `team_role_events`

The old owner retains their profile and any location grants but loses implicit authority. Their next API request will be evaluated against their explicit grants only.

### 2. Role revocation (`POST /api/team/roles/revoke`)

Removes all grants at a specific location for a staff member. Requirements:
- Owner-only (same as role assignment)
- Recent MFA required
- Cannot revoke from the owner themselves (`OWNER_ROLE_PROTECTED`)
- Subject must belong to the same organization
- Location must belong to the same organization
- All existing role grants at that location are removed
- Previous roles recorded in audit trail
- Returns `unchanged: true` if no roles existed at the location

### 3. Sole-owner profile protection (database trigger)

A `BEFORE DELETE` trigger on `profiles` prevents deletion of any profile that is the current `owner_id` of an organization. This protects against:
- Accidental profile cleanup removing the business owner
- Race conditions between role revocation and profile deletion
- Any code path that might try to cascade-delete the owner

### Error codes

| Code | HTTP | Meaning |
|---|---|---|
| `OWNER_REQUIRED` | 403 | Only the business owner can perform this action |
| `OWNER_ROLE_PROTECTED` | 403 | Cannot change/revoke the owner's own roles |
| `MEMBER_NOT_FOUND` | 403 | Subject profile not found in this organization |
| `TRANSFER_TO_SELF` | 403 | Cannot transfer ownership to yourself |
| `TRANSFER_REQUIRES_ACTIVE_ROLE` | 403 | New owner must have an active operating staff role |
| `ORGANIZATION_NOT_FOUND` | 403 | Business not found |
| `OWNER_PROFILE_PROTECTED` | 403 | Cannot delete a profile that owns a business |

## Database migration

Migration 045 (`045_ownership_transfer_and_revocation.sql`) adds:
- `protect_owner_profile()` trigger function and `trg_protect_owner_profile` trigger on `profiles`
- `revoke_team_role(UUID, UUID, UUID, UUID)` RPC — service_role only
- `transfer_business_ownership(UUID, UUID, UUID)` RPC — service_role only

All functions are `SECURITY DEFINER` with `search_path=public,pg_temp`. Privileges are restricted to `service_role` only. The migration is additive and does not modify any installed SQL or existing data.

## Verification

`ownershipTransfer.unit.test.js`: **17 tests** covering:
- Correct RPC parameter mapping for both new endpoints
- Non-owner denial (staff, platform-admin substitution)
- Password-only MFA denial
- All error code handling from RPCs
- Input validation (missing fields, extra fields, invalid UUIDs)
- Existing sole-owner protection in assign_team_role

Existing `ownerMfa.unit.test.js`: **21 tests** continue passing, confirming no regression in existing team routes.

Full API suite: **43 files, 1,163 tests** passed.
Workspace suite: **41 files, 459 tests** passed.

## Still NOT RUN

- Real PostgreSQL rehearsal of migration 045
- Hosted Supabase installation
- Browser/device manual journeys
- Concurrent transfer races in native PostgreSQL
- Real PostgREST/RPC acceptance
- Realtime channel revocation after ownership change
- Complete retained-directory removal protection
- Full ACC-05 two-tenant/two-location matrix

## Manual verification scenario

1. Prepare an owner, two staff members (A with admin role at location 1, B with no roles), and two locations.
2. Owner signs in with recent MFA. Attempt transfer to B (no active role) → `TRANSFER_REQUIRES_ACTIVE_ROLE`.
3. Transfer to A → succeeds. Verify `organizations.owner_id` changed. The old owner's next API request should use their explicit grants only.
4. New owner A revokes old owner's role at location 1 → succeeds. Old owner can no longer access location 1 resources.
5. Attempt to delete A's profile → `OWNER_PROFILE_PROTECTED`. A cannot be accidentally removed.
6. Record revision, environment and actual outcomes. Parent IMP-02/ACC-05 remain unaccepted until the full channel/role matrix passes.
