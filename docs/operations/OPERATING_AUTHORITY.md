# Shared merchant and location authority

Codex, 8 October 2026. IMP-02 implementation slice for IAM-03/IAM-04 and ACC-05. Read the [execution record](../implementation/PROGRESS.md), [task/worker location guide](STAFF_LOCATION_AUTHORITY.md) and [HTTP contract](../api/operating-authority.openapi.json). This is partial API evidence, not role/RLS/realtime or paid-production acceptance.

## Authority at the HTTP boundary

`requireRole` and `requirePolicy` now reuse the request-local persisted authority loader. A failed/missing organization or failed grant query returns 503 `LOCATION_AUTHORITY_UNAVAILABLE`; unavailable verification cannot fall through to another role or manufacture an empty dataset. A non-owner must have one valid operating grant satisfying both the required role and policy at the **same** location. Business-owned roles and explicitly declared system roles are eligible; foreign-business roles, blank/consumer roles and inherited wildcard properties are not. No permission map is merged across locations. New requests reload authority after grant removal.

Passing middleware is a preflight: the handler must still resolve and authorize the actual resource location. When a policy is required, `requireMessAccess` attaches only that location's successful grant as role/permission evidence; it never attaches another location's capabilities. The business owner retains implicit authority from persisted `organizations.owner_id`.

Platform administration is separate. `is_super_admin` grants neither an operating merchant role nor merchant ownership. Product trial, customer checkout/verification/cancellation and team administration use `requireProductOwner`, which requires the actual persisted business owner, even for a platform administrator. Existing platform-admin routes retain their separate recent-MFA/audited controls. No support impersonation/grant exception is introduced.

## Inspected mounted paths

| Entry | Current role/action and resource boundary | Remaining acceptance |
| --- | --- | --- |
| `PUT /api/kds/:id/status` | Dine product guard; explicit `orders:TransitionKitchen`; stored POS-order business/location; update also carries location predicate | Full atomic kitchen/order/stock state machine, dispatch and printer delivery |
| `GET /api/global/stats` | Persisted owner or admin/owner location role; every location, POS/member/attendance/payment query scoped to eligible locations; payment join filter applied in DB | Full pagination, paise/time/contract metric definitions and product-specific reporting |
| `GET /api/transport/dispatches` | Persisted owner or admin/owner/manager role; staff list restricted to granted destinations; business predicate retained | Pagination, source/stop authority and product/exclusion gates |
| `POST /api/transport/dispatches` | Required authorized destination; optional active worker profile bound to destination and business | Full request schema, durable request identity and audited dispatch acceptance |
| `PUT /api/transport/dispatches/:id/status` | Stored business/destination, valid known status, expected old status and destination predicates; same-status retry retains original record/time | Full approved transition/reversal policy, event identity and native concurrency acceptance |
| Customer product/billing/team endpoints using `requireProductOwner` | Persisted business owner only; platform flag cannot substitute | Business-sensitive MFA, full audit and time-limited support workflow |
| Role-guarded fixed billing/contracts and StayServe staff routes | Shared preflight uses the same tenant-safe grants; downstream location/transaction checks remain required | Their full route/RPC/action matrices and manual acceptance |

The existing customer app redirects/excludes the legacy global/transport screens. No screen was re-enabled and no new sales capability was added. Their reachable server routes still require safeguards. Existing API response envelopes are retained, and new guard/conflict codes are documented in OpenAPI. This inventory is deliberately partial; it does not cover every shared/inventory/report/product alias.

Report source failure returns a server error rather than fabricated zero totals. Legacy aggregate money fields and counts are not certified complete financial reports; database row limits, current member status versus purchased-period eligibility, timezone boundaries and float-based historical arithmetic remain reporting work.

Owners can still read their own historical dispatches whose destination is absent, so obligations are not erased or hidden from them. Such records cannot be changed implicitly: `DISPATCH_LOCATION_REQUIRED` requires a separate recorded repair/closeout decision. Staff cannot read unscoped rows. New dispatches require a destination. `DISPATCH_CHANGED` means the expected-status/destination write found no matching row; refresh before retrying. Same-status retry checks current authority first and does not rewrite completion time. This is not a claim of durable key-based idempotency or a complete dispatch transition policy.

## Verification, rollout and manual work

`authorityGuards.unit.test.js` and `operatingRoutesScope.unit.test.js` exercise real role/route middleware with synthetic mocked persistence. They verify tenant-owned/system/foreign grants, platform-versus-merchant separation, outages, next-request removal, single-location role/policy intersection, evidence without permission merging, kitchen location denial, scoped report/payment queries, dispatch destination/assignee denial, safe retries and competing-update conflict. Existing product-route/collection/staff suites are retained. Current commands/results and source fingerprints are in the [slice evidence](../testing/operating-authority.evidence.json).

No schema change or remote operation is needed. Installed migrations 029–031, identities, memberships, provider accounts, purchased terms and customer data are untouched. Roll out the compatible API code together: preflight changes require resource-level checks, including the kitchen patch. If forward recovery is required, correct the scoped implementation; restoring the old wildcard/owner bypass would restore the identified permission gaps. No legacy role or permission is automatically backfilled.

**NOT RUN:** real PostgREST relationship/filter acceptance, direct authenticated/anonymous DB/RPC denial, existing realtime-channel revocation, native database concurrency for dispatch, browser/device/manual actor journeys and paid-provider journeys. Fine-grained action permissions across every staff route, sole-owner/accepted-transfer protection, retained directory removal, business-owner MFA and approved support/expiry/financial policy remain parent-task work. Pilot exclusions need server-disabled-path proof before paid release; this slice does not certify that obligation.

Manual isolated-fixture checks:

1. Prepare two businesses and two locations in one business, a genuine owner, A-only admin/manager/chef and B-only roles. Never use customer records to exercise successful deletion or dispatch changes.
2. Verify A-only kitchen permission cannot change B's order, including when a B cashier role exists. An allowed A transition may succeed. Supply A in the request while targeting a B resource; it must still deny.
3. Verify the report includes only role-eligible locations and current grant removal stops the next request. Simulate a source failure in staging: show failure rather than zero money. Verify actual nested payment filtering separately.
4. Verify staff dispatch lists/mutations are destination-scoped, cross-location/inactive assignees deny, competing edits return conflict and a repeated completion retains its time. Unscoped historical records remain visible to their owner but changes return the review code.
5. Verify platform-admin status alone cannot manage a merchant's products/team. Separately verify genuine own-business ownership still works. Platform admin operations continue through their own MFA/audit route.
6. Record revision, environment and actual outcomes; no whole ACC-05 or IMP-02 acceptance follows from this partial HTTP slice.
