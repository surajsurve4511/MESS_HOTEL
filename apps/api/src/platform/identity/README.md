# Identity and owner bootstrap

Supabase Auth verifies confirmed identity. Existing memberships are read without reassignment. A missing owner profile now returns `BUSINESS_SETUP_REQUIRED`; GET context reads perform no provisioning. The explicit `/business-setup` POST invokes migration 029's service-only `complete_owner_workspace_setup` transaction, which locks the verified identity, calls the installed bootstrap and records one immutable initial billing/timezone snapshot. Staff signup uses invitation acceptance instead.

Unknown database failures are mapped to safe retry errors, with no sequential creation fallback. Account deletion is disabled pending an audited retention/closeout workflow. See [transactional rollout](../../../../../docs/operations/TRANSACTIONAL_ONBOARDING.md) and migration 021.

Read the [current setup guide](../../../../../docs/operations/RESUMABLE_ACCOUNT_SETUP.md) and [HTTP contract](../../../../../docs/api/identity.openapi.json). Malformed headers, unconfirmed identities and unavailable Auth/database services have distinct safe outcomes. Password reauthentication uses a separate disposable Auth client, never the shared admin client; returned identity must match the verified account. Owner billing reads are scoped to the current business. No browser table writes are granted by the new schema.

Login reads only `plan_name`, `status` and `current_period_end` from the legacy subscription table. The configured database lacks its historical optional `notes` column; selecting that unused field caused `/api/auth/me` to return 503. Regression tests cover both an existing subscription and no subscription on that schema. Genuine failed context reads still fail closed; no schema change or account reset is required.
