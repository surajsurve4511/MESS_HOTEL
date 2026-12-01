# MessMaster API

Author: Codex, 5 October 2026. Owns members, fixed-period contracts, member billing and attendance; restaurant and hotel money are separate.

`fixedContracts.routes.js` validates new-member and renewal purchases and calls the service-only contract transaction (025, extended by 026). `fixedEntitlement.js` resolves date-specific funding and frozen meals; aggregate subscriber status is not authority for renewed periods. `collections.js` calls the immutable receipt transaction. Legacy member records remain explicitly legacy; monthly generation must exclude fixed-period contracts. Never add a direct-insert fallback when a transaction response is uncertain.

See [fixed-contract rules and rollout](../../../../../docs/operations/FIXED_MEMBER_CONTRACTS.md) and [collection recovery](../../../../../docs/operations/MEMBER_COLLECTIONS.md). From the repository root run `npm run test:unit` and the separate isolated `npm run test:foundation-db`. No browser or live customer data is part of those tests.

`cancellations.js` (6 October 2026) validates the checked receipt from migration 027's owner-only RPC. It changes service eligibility, not financial balances. Fixed entitlement includes nested cancellation history; never let full payment or manager credit reactivate a cancelled date. SQL and API enforce the same first-excluded-date rule. Fee credits are separate below; refunds remain unfinished.

`creditNotes.js` (7 October 2026) calls migration 028's explicit owner fee-credit transaction after cancellation takes effect. It verifies the approved snapshot and receipt; `collections.js` reports adjusted debt and member liability without changing original received money. Credit notes do not reactivate service. See [adjustment limits and tests](../../../../../docs/operations/MEMBER_ADJUSTMENTS.md); reversals and returned-money evidence remain unimplemented.

16 October fixed-pilot additions: `sessions.routes.js` and migration 035 implement staff participation, cutoff/preparation and atomic meal consumption; `statements.routes.js` and 037 consolidate fixed-member financial history. Migration 036 promotes the manual refund proposal; it records evidence, not provider transfers. Migration 038 backs the platform Razorpay worker with a durable inbox. Migrations 035–038 remain uninstalled. See [scope, recovery and acceptance](../../../../../docs/operations/FIXED_PILOT_COMPLETION.md).
