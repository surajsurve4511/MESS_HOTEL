# Product workspace separation

Implemented by Codex, 3 October 2026. Related requirements: PLT-05, PLT-06, PLT-11, SUB-01, IAM-03, MES-14. This is a product-isolation increment, **not completion of M1, D1 or S1**.

## What now differs

| Product | Entry | Operational navigation and records |
| --- | --- | --- |
| MessMaster | `/mess/today` | Today, Members, Plans, Meals, Attendance, Dues, Reports. Member register, meal planning/attendance and existing member billing; not tables or stays. |
| DineMaster | `/restaurant/today` | Today, Orders, Tables, Menu, Kitchen, Payments, Reports. Existing restaurant orders, table service, KDS, collection and order-audit screens. Reports currently expose the order audit, not complete shift/contribution reporting. |
| StayServe | `/room-service/today` | Today, Rooms & Stays, Guest Orders, Service Menu, Delivery, Folios. Separate views of the existing room/stay, service-order and food-service settlement workflow; its own kitchen controls do not require DineMaster. |

Products & Billing, Business Locations, Team & Access (owner), and account settings stay shared. Navigation uses the URL product, never `organization.type`. A business may use multiple products without another login. The existing orange/navy theme remains shared. Legacy growth screens are removed from launch navigation; their source and data remain intact.

The product selector opens a real operational dashboard. A product with no subscription displays activation guidance, not another product's modules. Existing inactive subscriptions retain read access with a renewal notice; server writes still require active access. This preserves the previous expiry rule—it does not implement the SRS's future action-specific closeout policy.

Old mess and restaurant entry bookmarks redirect to canonical product URLs. Ambiguous `/dashboard` and `/dishes` bookmarks return to product selection; they cannot guess a product from business type. Meal planning links directly to its own dish library. Identity, business, location and product switches remount/isolate query caches and cancel obsolete queries; the URL restores the selected product on refresh.

## Data and server checks

- Mess dashboard/reporting no longer reads restaurant/POS orders or adds their sales to member collections. It never substitutes orders for missing attendance. Component query errors return an unavailable response instead of false zero metrics. Initial reports distinguish marked meals from unique members or preparation forecasts.
- StayServe uses the verified sidebar location. Room/stay/menu/folio displays filter to that property; historical orders use the order's own `mess_id`, so checked-out orders do not vanish just because their stay is inactive. The subsequent [branch-scope increment](MEMBER_COLLECTIONS.md) adds server-side location authorization and filters the board to the selected property. Its latest 500 property orders are not a complete history or guaranteed complete unresolved queue.
- Product middleware now protects legacy POS/tabs/KDS as DineMaster, meal planning and analytics as MessMaster, and shared recipes/ingredients through either owning product. Products without any subscription no longer receive unrestricted GET access; expired existing subscriptions retain GET access.
- Legacy public POS orders and restaurant QR session/order creation verify the location's approved business and DineMaster entitlement on the server. Existing StayServe entitlement checks remain independent.
- The initial workspace-separation change involved no SQL migration, account deletion, trial activation or payment. The subsequent collections increment installed additive migration 024; see its separate rollout record.

## Remaining launch blockers

This does not complete the endpoint/RLS/action-scope audit. The shared location helpers and StayServe board now enforce branch assignments, but shared/legacy extension APIs, fine-grained role-specific screens and explicit post-expiry closeout remain open. Recipe data is still shared at business level; restaurant-specific selling-price/channel rules and atomic legacy order hardening remain required. The legacy POS/table-session and restaurant engines have not been unified.

Subsequent migrations 025–028 delivered fixed contract snapshots, sequential renewals, service cancellation and bounded owner fee credits; see [fixed contracts](FIXED_MEMBER_CONTRACTS.md) and [owner adjustments](MEMBER_ADJUSTMENTS.md). Meal-pack credits, cutoff/reservations, complete statement allocations, financial reversals and returned-money tracking remain open. Existing monthly bill summaries are not a complete receivables ledger: collections on paid bills must not be sold as comprehensive cash flow/aging. StayServe still lacks the full SRS delivery state/assignment/reason workflow and PMS reconciliation. The current folio is food service only. Hardware, browser/device and payment-provider acceptance remain manual/pending; no product is certified sale-ready by these changes.

Suraj approved a fixed-period MessMaster first pilot on 7 October; other products are previews. The [demo/release boundary](CLIENT_DEMO_AND_RELEASE.md) blocks new preview checkout and defaults live MessMaster checkout off without changing existing subscription facts, access or cancellation.

## Resilient UX, job separation, and error boundary increment (23 November 2026)

Target requirements: PLT-03, PLT-04, PLT-05, PLT-06, PLT-11, NFR-08 (IMP-04).

### Key implementations

1. **Recoverable Error Boundaries (No White Screens):**
   - Implemented `ErrorBoundary` in `apps/workspace/src/components/common/ErrorBoundary.tsx`.
   - Wraps root routing in `App.tsx` and main workspace outlet in `AppLayout`.
   - Traps unexpected rendering errors, logs them safely without leaking authentication tokens or credentials, and renders an accessible card using design tokens (`var(--color-navy)`, `var(--color-primary)`).
   - Provides an immediate "Try again" action, "Return to products" (`/platform`), and "Sign in again" (`/login`).
   - Verified via unit tests in `src/components/common/ErrorBoundary.unit.test.tsx`.

2. **Query Cache Scope Isolation on Location Switch (PLT-05):**
   - Updated `AppLayout` in `App.tsx` to include `activeMess?.id` in both the QueryClient scope identifier and provider `key`:
     `const scope = `${user?.id ?? 'public'}:${organization?.id ?? 'none'}:${activeMess?.id ?? 'none'}:${product ?? 'account'}``
     `<QueryClientProvider client={client} key={`${product ?? 'account'}:${activeMess?.id ?? 'none'}`}>`
   - Switching locations within a product now immediately disposes in-flight queries and remounts an isolated cache, preventing delayed responses from Location A from populating Location B.

3. **Job Separation Across Operational Roles:**
   - Implemented `filterNavigationByRole` and `isPathAllowedForRole` in `apps/workspace/src/platform/products/productNavigation.ts`:
     - **Kitchen jobs** (`chef`, `cook`, `kitchen`): Mess sees Today, Meals, Attendance; Restaurant sees Today, Kitchen (KDS); StayServe sees Today, Guest Orders, Delivery.
     - **Cashier jobs** (`cashier`, `billing`): Mess sees Today, Members, Dues; Restaurant sees Today, Orders, Tables, Payments; StayServe sees Today, Rooms & Stays, Folios.
     - **Reception jobs** (`reception`, `frontdesk`): StayServe sees Today, Rooms & Stays, Guest Orders, Folios.
     - **Floor staff** (`waiter`, `floor`, `delivery`, `staff`): limited to operational floor items (Orders/Tables or Attendance or Guest Orders/Delivery).
     - **Owner / Manager / Admin**: full suite for active licensed products.
   - Wired `Sidebar.tsx` to `filterNavigationByRole`.
   - Wired `ProductBoundary.tsx` to `isPathAllowedForRole` so direct deep links to unpermitted screens show an accessible restricted-access card and a return link rather than exposing unprivileged interfaces.
   - Verified via 16 unit tests in `src/platform/products/ProductNavigationRoles.unit.test.ts`.

4. **Network Offline & Conflict Status Monitoring (NFR-08):**
   - Implemented `NetworkStatusBanner` in `apps/workspace/src/components/common/NetworkStatusBanner.tsx`.
   - Listens to `online`/`offline` browser events.
   - Shows a prominent, accessible notification (`role="status"`) when disconnected and confirmation when restored. Mounted globally in `AppLayout`.

5. **360px Touch Targets and Keyboard Focus (NFR-08):**
   - Added global `:focus-visible` styling (`outline: 2px solid var(--color-primary); outline-offset: 2px;`) across buttons, links, inputs, and controls.
   - Enforced `min-height: 44px; touch-action: manipulation;` on interactive buttons (`.btn`, `.btn-primary`, `.btn-secondary`, `.hos-button`).
   - Enhanced `@media (max-width: 480px)` and `@media (max-width: 360px)` responsiveness in `index.css`: adjusted `--sidebar-collapsed-width` to 56px, optimized container padding, and protected stats grids.

## Verification and manual acceptance

Run `npm run test:unit` for isolated, single-worker Node tests; no browser, live database or payments. Product tests cover navigation ownership, unactivated/expired/error entry, independent StayServe access, location filtering, public entitlement denial and non-mixed mess reporting. Strict workspace typechecking and structure/document checks are separate. No coverage percentage is claimed.

1. Restart your existing development session with `npm run dev`, then sign in at `http://localhost:5173/login` and open **Products & Billing**. No default credentials or automatic trial activation have been added.
2. Open an already activated product. If one is not activated, verify its blocked state first; start its test trial only if you intend to test it.
3. Switch products using **Product workspace** in the sidebar. Mess shows members/meals, Dine shows tables/orders, StayServe shows rooms/folios. Refresh each URL and confirm it keeps the same product, independent of the business type recorded at signup.
4. Open Members, Plans and Dues: each must open its own section. Visit Meals → Dish library. Confirm Mess Reports never shows restaurant orders, tables or POS totals.
5. In StayServe, visit every section and change the sidebar location. Rooms, active guests, service menu, fulfilment and folios must belong to that property. Use dedicated test records for check-in/order/settlement checks; never record a collection unless it was actually received.
6. Test an unactivated product deep link: it must show activation guidance without mounting operational controls. For an existing expired subscription, confirm the history-only notice and rejected writes. Do not alter database dates solely to perform this check.
7. Recheck location closing/checklist behavior. No new location should have appeared and existing data must remain unchanged.

Browser/cursor automation and heavy builds were deliberately not used, following the user's testing preference.
