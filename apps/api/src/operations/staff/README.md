# Staff operations

Codex, 8 October 2026. Task/worker directory operations use current persisted business/location authority through `lib/authz.js`. Stored resource location controls mutations; task lists cannot bypass revocation through creator/assignee identity. `staffScope.js` validates optional assignees against active workers and same-business profiles at the authorized location; directory records never grant login/team authority.

Read the [authority matrix and limits](../../../../../docs/operations/STAFF_LOCATION_AUTHORITY.md) and [HTTP contract](../../../../../docs/api/staff.openapi.json). Focused mocked tests are `src/tests/staffScope.unit.test.js`; they are included in the API unit command. No remote schema or data operation is needed for this slice. Fine-grained action permissions, legacy deletion retention, transactional/idempotent credits and menu generation, pagination, full validation and direct DB/realtime acceptance remain open work.
