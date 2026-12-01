# Material dispatch

Codex, 8 October 2026. `transport.routes.js` checks the destination's current persisted role and binds an optional assignee to an active worker at that business/location. Status changes resolve the stored destination and compare prior status/destination; same-status retry preserves the original time. Owners can read unscoped history, but changes require a separate recorded repair.

Read the [authority matrix and limits](../../../../../docs/operations/OPERATING_AUTHORITY.md). Full dispatch transitions, source/stop scope, durable identity, pagination, request validation and server-side pilot exclusions remain open. The current customer workspace keeps this legacy extension excluded; no sales capability was enabled. No stock/financial posting or remote migration is introduced by this slice.
