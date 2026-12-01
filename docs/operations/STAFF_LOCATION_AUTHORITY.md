# Task and worker location authority

Codex, 8 October 2026. IMP-02 slice for IAM-03/IAM-04 and ACC-05. Implemented API checks are **not** complete role, direct-DB or realtime acceptance. See the [execution record](../implementation/PROGRESS.md) and [staff HTTP contract](../api/staff.openapi.json).

The subsequent [shared-authority slice](OPERATING_AUTHORITY.md) also replaces business-wide role/policy merging and platform-to-merchant bypasses, and hardens selected kitchen/report/dispatch paths. It preserves this task/worker matrix; full fine-grained staff action and retention acceptance is still open.

## Current API boundary

The mounted `/api/tasks` and `/api/workers` routers require confirmed Supabase identity and an active business. Every location check uses the server-resolved business and actor plus persisted `organizations.owner_id` or current location grants. Membership in a business, task creator/assignee identity, a worker directory record or a browser-selected location does not independently grant location access. Grants are cached only within one HTTP request; the next request reloads them.

The existing location helper admits the persisted business owner or an explicit operating grant. Subscriber/member/customer grants and missing/blank role names are denied; action permissions, when a caller requires them, must be own boolean-true properties on the same location's grant. This slice preserves existing staff action rules. Fine-grained cashier/kitchen/manager permissions and privileged business-owner MFA remain unaccepted parent-task work; an operating location grant is not proof of least-privilege authorization for every action.

| Mounted entry | Location/resource proof | Additional bound record |
| --- | --- | --- |
| `GET /api/tasks/board` | Explicit location checked, or list restricted to currently authorized business locations | No creator/assignee OR clause bypass |
| `POST /api/tasks` | Requested location checked | Optional assignee is an active worker at that location with profile in the same business |
| `PUT /api/tasks/:id`, `PUT /api/tasks/:id/status`, `DELETE /api/tasks/:id` | Stored task business and location checked before effects | Supplied location cannot override stored location |
| `PUT /api/tasks/:id/assign` | Stored task business and location checked | Active same-location/business worker; null clears assignment to open |
| `POST /api/tasks/generate-from-menu` | Requested location checked | Menu week selected by both ID and location before any slot read; persistence errors cannot report generated success |
| `GET /api/workers` | Explicit location checked, or list restricted to currently authorized business locations | Attendance comes only from selected workers |
| `POST /api/workers` | Requested location checked | Directory creation does not issue Auth identity or team grants |
| `PUT /api/workers/:id`, `DELETE /api/workers/:id`, `POST /api/workers/:id/punch-in`, `POST /api/workers/:id/punch-out` | Stored worker business and location checked before effects | Removal's task-unassignment query also restricted to the worker's location |
| `GET /api/workers/my-tasks` | Current authorized locations intersect assignee identity | Old assignments do not survive removal of all grants |
| `GET /api/workers/attendance-today`, `GET /api/workers/credits` | Requested location checked | Linked worker IDs bound to that location |

This inventories these two routers only. It does not claim every product, export, RPC, job or realtime channel was audited. No new route alias was added. Existing API paths and response envelopes are retained, so the current task/worker screens can use their existing error handling. Unauthorized location operations return 403; invalid non-null assignee IDs return 400; failed authority reads return generic server errors. With no authorized locations, task lists return their existing empty shape without reading tasks. An outage returns an error instead of a false empty dataset.

## Verification and remaining limits

`staffScope.unit.test.js` uses synthetic identities and mocked persistence, with actual Express route stacks and the shared location helper. It covers all eight existing-resource mutation routes denying unassigned/foreign locations before writes, authority outages, successful authorized edits, next-request revocation, scoped lists, assignee/menu binding, empty scope, persistence failure and malformed/inherited grants. Existing collections/operations-security tests continue to cover location permission borrowing and owner authority.

No SQL migration is required for these HTTP checks: existing organization, role, worker and menu relationships are reused. Installed migrations remain 029–031; this slice connects to no remote database and changes no existing data. Deployment uses ordinary compatible API code rollout. Preserve the location checks if a forward correction is needed; restoring the old business-wide task list reopens the identified access gap.

Still **NOT RUN**: browser/mobile/keyboard checks, real PostgREST relationship verification, direct authenticated/anonymous DB/RPC denial and existing realtime connection revocation. This slice does not add atomic task-credit posting, idempotent menu generation, complete request validation/pagination, a retained worker-removal workflow or owner protection for legacy directory cleanup. Legacy task/worker deletion and task-credit/salary mutations require separate retention/integrity review before paid release; location checks alone do not certify those flows. No financial, grace/expiry or retention policy is inferred.

User/operator manual scenario in a deliberately isolated test business:

1. Prepare two locations A/B, an owner, and staff explicitly assigned only A. Create synthetic tasks/workers/menu weeks at both.
2. Sign in as A staff. Task/worker lists must contain only A. Direct attempts to edit/status/assign/delete B records or punch B workers must deny without effects. Do not execute successful deletion on records with obligations/history.
3. Use an A task with a B worker or B menu-week ID; assignment/generation must deny. An active A worker and A menu may succeed under the current operating grant.
4. Remove A's grant through the supported team controls, then make a new HTTP request. Old assigned tasks must disappear and mutations must deny. Test UI refresh and cache clearing separately; no claim is made about already-open realtime connections.
5. Record exact revision, environment and actual outcomes. Parent IMP-02/ACC-05 remain unaccepted until the full channel/role matrix passes.
