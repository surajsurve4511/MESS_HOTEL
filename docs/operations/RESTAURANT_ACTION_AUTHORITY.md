# Restaurant mutation permissions

Codex, 8 October 2026. Partial IMP-02 implementation for IAM-03, IAM-04 and NFR-01. Read the [execution record](../implementation/PROGRESS.md), [HTTP contract](../api/restaurant-actions.openapi.json), [fingerprinted evidence](../testing/restaurant-action-authority.evidence.json) and [core database rollout](RESTAURANT_CORE_AUTHORITY.md). This does not accept complete ACC-05, Dine sales or paid production.

**Rollout update, 9 October:** The four restaurant SQL corrections are now installed together as immutable migration 032. [Current rollout and recovery status](BUSINESS_INTEGRITY_FIXES.md) and [hosted evidence](../testing/restaurant-integrity-rollout.evidence.json) supersede the historical uninstalled/NOT RUN deployment statements below. Earlier suite counts and proposal descriptions describe their original revisions. Compatible hosted API/client deployment, business-function/application-HTTP and manual acceptance remain unverified.

## Existing permissions enforced at the resource location

Previously, these seven restaurant mutations checked operating location membership but did not require an action policy. The state machine skipped its optional permission check when routes supplied no evidence. Payment details could be written before any action check. The implementation now requires the existing policy, reloads persisted authority per request, checks the actual stored resource location and supplies only that location's explicit permissions to the state machine. A platform-admin flag, role name, request-supplied actor/permissions or powerful grant at another location cannot authorize the mutation.

| Mounted restaurant path | Required existing policy | Resource boundary |
| --- | --- | --- |
| `POST /api/restaurant/orders` | `orders:manage` | Requested, verified business location; optional table must belong there; policy checked before sequence/insert |
| `PUT /api/restaurant/orders/:id/confirm` | `orders:manage` | Stored order location; already-confirmed retry also reauthorizes |
| `PUT /api/restaurant/orders/:id/reject` | `orders:TransitionVoid` | Stored order location; already-rejected retry also reauthorizes |
| `PUT /api/restaurant/orders/:id/add-items` | `orders:manage` | Stored order location before item resolution, ticket insertion and totals write |
| `PUT /api/restaurant/orders/:id/status` | Target-status policy below | Stored order location; known status and bounded reason validated before persistence |
| `PUT /api/restaurant/orders/:id/payment` | `orders:TransitionBilling` | Stored order location, before payment details; failed details write cannot invoke paid transition |
| `PUT /api/restaurant/kot/:id/status` | `orders:TransitionKitchen` | Stored ticket location and matching parent order; update pins ticket ID, location and parent |

The policy definitions are shared in `@hospitalityos/contracts/restaurant-actions`; they preserve the existing state-machine taxonomy:

| Target status | Required policy |
| --- | --- |
| `confirmed`, `completed` | `orders:manage` |
| `preparing`, `partially_ready`, `ready` | `orders:TransitionKitchen` |
| `served`, `bill_requested` | `orders:TransitionFloor` |
| `billed`, `paid` | `orders:TransitionBilling` |
| `cancelled`, `rejected`, `voided` | `orders:TransitionVoid` |

Known `pending` uses the existing generic manage policy but has no incoming lifecycle transition; the state machine still rejects an invalid edge. This changes no lifecycle transition, void/refund/tax/price rule or role record. Explicit `orders:*`, `*` or `all` booleans retain the existing wildcard meaning. Inherited properties, string booleans, missing evidence and unknown target policies fail closed. Genuine ownership comes from current `organizations.owner_id`, not an Owner label.

Staff, kitchen and unrecognized-source state-machine calls can no longer skip permissions by omitting them. API calls carry the verified location into the dependent order read and optimistic status/location update. Related KOT/table/session queries also carry the parent location, so a malformed historical table link cannot address another location implicitly. Server-internal `system`/`customer` exemptions remain; their complete independent actor/channel review is still required.

KDS also had a functional authorization defect: its resource select omitted `mess_id`, making the required location lookup unavailable. The select now includes it. A missing/mismatched parent returns `409 KOT_PARENT_UNAVAILABLE`; a competing ticket change returns `409 KOT_CHANGED`, before dependent item writes or synchronization. Parent persistence errors do not fall through to writes. Kitchen synchronization carries actor, location and permissions instead of silently omitting evidence. This is a scoped safeguard, not an atomic whole-order transaction.

## Truthful client actions

Order list/detail responses intersect lifecycle transitions with current permissions at each row's location. All-location lists do not merge action rights between rows. KDS reads separately return `can_update_status`; retaining read access does not imply write permission. Missing or malformed action evidence cannot manufacture buttons, and prototype-like strings are excluded from the display registry.

`GET /api/restaurant/capabilities?messId=...` is a no-store, current-location read returning an explicit create-order boolean. Its strict UUID query and response schema are shared. `useRestaurantCapabilities` uses the existing serial/abort/late-response controller and actor/business/location/grant/credential binding; malformed or foreign replies cannot unlock creation. Unavailable verification hides ordering controls with Retry. The New Order buttons/form require verified permission; the payment dialog requires a current feed row with a `paid` action. Every submission rechecks the server independently, including between polls. Capability/lifecycle hints do not guarantee entitlement, transaction success or immediate realtime revocation.

## Verification, rollout and limits

New coverage includes the seven actual route middleware stacks and handlers with synthetic persistence, wrong-location permission borrowing, platform/foreign/consumer denial, next-request removal, authorized create/add/payment/kitchen operations, scoped retries, payment and parent failures, target policy mapping, missing/inherited state-machine evidence, related-record predicates and safe diagnostic output. Workspace checks validate capability/row hints and render actual action/order/kitchen components in Node. Existing controller cancellation/context tests remain in the full suite. **No coverage percentage is measured and no browser/provider acceptance is implied.** Exact commands, counts and current source fingerprints are recorded in the evidence.

No schema change is needed for this API/client slice: it uses existing persisted grants and permissions. **No remote operation occurred. Installed migrations through 031 and live customer/financial data are unchanged. The three earlier SQL access proposals remain unnumbered and uninstalled.** Direct DB/RPC access can still bypass HTTP guards until its separately reviewed rollout is complete.

Deploy compatible API and clients together. In an isolated staging fixture, verify genuine owner, A-only chef/floor/cashier/manager, B-only powerful grants and a non-operating member; exercise both authorized actions and denial before writes. Revoke a permission between render and submit, and verify the next server operation denies. Verify keyboard/mobile disabled/error states, slow actor/location/credential switches, payment-dialog withdrawal and capability retry. Use current role definitions; an old/custom role with empty permissions must be explicitly reviewed, never automatically upgraded because its name says Manager. Recovery is a scoped correction forward, not restoration of optional permission bypasses.

**NOT RUN:** actual hosted grants/schema/PostgREST/RPC/realtime, native transaction/concurrency acceptance, manual browser/device journeys, financial reconciliation, printers/providers, production build/load or sales signoff. Payment-details and status writes, confirmation/KOT creation, items/totals, stock and audit remain separate legacy operations; lifecycle failure can still leave partial results. Durable request identities, complete input/response schemas, append-only reliable audit, full transition/discount/refund rules, permissions for the other restaurant endpoints/aliases and privileged merchant MFA remain required. IMP-02 stays **in-progress** and paid production stays **not certified**.


The 9 October [business-integrity corrections](BUSINESS_INTEGRITY_FIXES.md) supersede the affected payment/add/KOT/guest behavior and source evidence above. Their additional SQL dependency is required before the updated API is deployed; historical counts remain evidence of the earlier revision only.
