# HospitalityOS — Software Requirements Specification

**Version:** 0.1 — proposed business baseline, not an implementation-completion statement<br>
**Prepared:** 2 October 2026<br>
**Author:** Codex, for Suraj<br>
**Purpose:** define three saleable subscription products through the business outcomes, operating rules, boundaries and acceptance evidence each requires.

This document is the proposed forward-looking product specification. It supersedes the one-time-sale and AR-first recommendations in `INDIA_HOSPITALITY_OPPORTUNITY.md`. `SUBSCRIPTION_PRODUCTS.md` remains an implementation-history reference, not proof that the requirements below are complete. No prices, application behaviour, accounts or database records are changed by this document.

“Shall” identifies a requirement within its assigned release. A proposed commercial policy is not an approved customer contract. Requirements become release commitments only after scope approval and acceptance testing. Numerical performance and business targets below are hypotheses or engineering acceptance targets, not measured current results.

Implementation companion, 8 October 2026: the [completion plan](../implementation/README.md), [work packages](../implementation/TASKS.md), [requirement traceability](../implementation/traceability.json) and [release stopping gates](../implementation/RELEASE_GATES.md) organize remaining delivery and verification. They do not alter the requirements or approve unresolved DEC policies.

## Contents

1. [Business strategy and evidence](#1-business-strategy-and-evidence)
2. [Product boundaries and release scope](#2-product-boundaries-and-release-scope)
3. [Actors, permissions and ownership](#3-actors-permissions-and-ownership)
4. [Shared platform and location lifecycle](#4-shared-platform-and-location-lifecycle)
5. [SaaS subscriptions and commercial rules](#5-saas-subscriptions-and-commercial-rules)
6. [MessMaster requirements](#6-messmaster-requirements)
7. [DineMaster requirements](#7-dinemaster-requirements)
8. [StayServe requirements](#8-stayserve-requirements)
9. [Shared kitchen, inventory and money](#9-shared-kitchen-inventory-and-money)
10. [Customer growth and measurement](#10-customer-growth-and-measurement)
11. [Platform-owner administration](#11-platform-owner-administration)
12. [Data model and external interfaces](#12-data-model-and-external-interfaces)
13. [Non-functional requirements](#13-non-functional-requirements)
14. [Acceptance scenarios and release gates](#14-acceptance-scenarios-and-release-gates)
15. [Current project gaps and implementation sequence](#15-current-project-gaps-and-implementation-sequence)
16. [Decisions requiring validation](#16-decisions-requiring-validation)

## 1. Business strategy and evidence

### 1.1 Recommendation

Build one shared SaaS foundation and three independently useful products. Launch MessMaster with independent hostel/PG mess operators serving approximately 100–500 members in one reachable local cluster. This segment and launch order are recommendations to validate, not established demand.

The buyer pays for a reliable daily outcome: accurate cooking quantities, explainable member balances, fewer missed orders or correctly settled guest services. The software must also work for the cashier, cook and receptionist who do not make the purchase decision. More modules do not necessarily create more value.

Do not launch three broad suites simultaneously. Prove one complete workflow with paid renewals, then reuse the foundation for another buyer. AR remains out of scope until operational adoption and an incremental commercial benefit are established.

### 1.2 Market evidence and its limits

Official pages reviewed on 2 October 2026:

| Source | Observed offering | Implication, not a vendor-performance claim |
| --- | --- | --- |
| [MessMitra pricing](https://messmitra.com/pricing) | Attendance, leave/headcount features and ledgers; advertised ₹1,499/30 days and ₹9,999/year, GST extra. | Basic mess administration already has direct competitors. Higher pricing needs demonstrated additional value. |
| [TiffinManager](https://www.tiffinmanager.com/) | Subscription, preparation-cutoff, delivery and wallet workflows; advertised entry pricing ₹499/month. | Home-tiffin operators require delivery logic and may not support high-touch onboarding economics. |
| [Petpooja packages](https://www.petpooja.com/poss/pricing) | Billing, inventory and reporting, with kitchen-display and QR-ordering offerings. | A generic restaurant POS checklist is insufficient differentiation. No reliable comparable numeric quote is assumed here. |
| [eZee/Yanolja hotel platform](https://www.ezeeabsolute.com/hotel-management-software-in-india.php) | Hotel operations, guest service requests and bill viewing alongside reservation capabilities. | StayServe must complement an existing hotel system or replace a clearly identified manual workflow. |

Vendor pages establish category offerings, not local willingness to pay, our market share, achievable savings or a guarantee of reliability. Interviews and observed operations are still required. No customer outreach was performed for this specification.

### 1.3 Buyer qualification

| Segment | Buyer / daily users | Qualifying pain | Initial decision |
| --- | --- | --- | --- |
| Hostel/PG mess operator | Owner / manager, cook, attendance staff, member | Recurring meal counts, credits, dues and renewals currently disputed or manual | First segment; mess operations only, not hostel rent management |
| Small café or restaurant | Owner / cashier, waiter, kitchen | Lost tickets, slow service, poor reconciliation or repeat visits | Second product; qualify printing and network requirements before sale |
| Independent hotel with kitchen | Owner or GM / reception, kitchen, delivery staff, guest | Meaningful in-room demand and missed service or billing | Third product; integration fit is a qualification gate |
| Home-tiffin delivery business | Owner / packer, delivery worker | Daily pauses, delivery lists and delivery-linked charges | Later MessMaster extension; not automatically covered by attendance |
| Corporate/institutional caterer | Contractor and procurement / supervisors | Contract pricing, subsidies, institutional reconciliation | Later; procurement and account requirements need separate discovery |
| Full hotel, PG property manager, event caterer, large chain | Multiple decision makers | Reservations, rent, event costing, central procurement, integrations | Not the initial product promise |

### 1.4 Validation and business economics

Interview roughly 15 operators; observe at least five real service or closing sessions. Ask to see recent counts, disputes and software bills, not just feature preferences. Record buyer, urgent problem, frequency, financial consequence, current workaround, switching cost, devices, connectivity and willingness to run a paid pilot.

Recruit 3–5 similar mess operators for bounded pilots. Record a baseline before activation and compare similar service periods. First commercial milestone: ten customers renewing for three billing cycles, with measured benefit and manageable support effort. This is a target, not a forecast.

Use realized recurring revenue after discounts, excluding taxes and merchant food sales. At an illustrative ₹2,000/location/month: 100 locations produce ₹2 lakh monthly recurring revenue; 500 produce ₹10 lakh; 1,000 produce ₹20 lakh. These are arithmetic scenarios, not earnings predictions. Track hosting, messaging, gateway costs, support labour, acquisition and salaries separately. Do not estimate SaaS opportunity as a percentage of India's total food sales.

Example benefit hypothesis: eight genuinely avoidable portions × ₹35 avoidable cost × 26 days = ₹7,280/month. Verify preparation actually changes; fixed salaries and already-purchased unusable stock are not automatically avoided costs. Collecting existing receivables is cash-flow improvement, not automatically incremental profit.

## 2. Product boundaries and release scope

### 2.1 Product is not plan

A **product** solves a distinct workflow. A **plan** changes capacity and automation within that product. An **organization** owns business records; a **location** is a physical operating site. One organization may subscribe to multiple products and use them at the same location.

| Product | Core record and outcome | Initial navigation | Explicit exclusions |
| --- | --- | --- | --- |
| MessMaster | Member contract → meal entitlement → planned meal → redemption → renewal | Today, Members, Plans, Meals, Attendance, Dues, Reports | Restaurant table operations; hotel stays; payroll; delivery routing at first launch |
| DineMaster | Order → kitchen ticket → service → bill → settlement | Today, Orders, Tables, Menu, Kitchen, Payments, Reports | Member meal-credit rules; room allocation; aggregator integration at first launch |
| StayServe | Active stay → guest request/order → fulfilment → service folio | Today, Rooms & Stays, Guest Orders, Service Menu, Delivery, Folios | Reservation engine, OTA/channel manager, accommodation accounting, full housekeeping management |
| Shared platform | Identity, business configuration, product access, staff, audit, exports | Workspace/product switcher, Team, Business Settings, Products & Billing | One unrestricted global menu for every staff member |

Each product includes the minimum kitchen and settlement tools necessary to fulfil its own transactions. A hotel must not have to buy DineMaster merely to fulfil StayServe food orders. DineMaster is required for a separately operated dine-in/takeaway workflow. Combined kitchens reuse execution components without charging twice for the same transaction or producing duplicate orders.

### 2.2 Release labels

| Label | Meaning | Required dependencies |
| --- | --- | --- |
| F0 | Shared foundation required before any paying pilot | Security, safe data lifecycle, product separation, billing and support controls |
| M1 | First saleable MessMaster workflow | F0 plus applicable shared transaction and quality requirements |
| M2 | Mess growth/optimization extension | Proven M1 usage; value and pricing validation |
| D1 | First saleable DineMaster workflow | F0; independently hardened restaurant transaction path |
| S1 | First saleable StayServe workflow | F0; verified stay and folio workflow; qualified settlement integration |
| X | Later extension, excluded from initial sales promises | Separate discovery and release approval |

An F0 requirement concerning an order engine must be satisfied when that product launches; F0 does not require implementing all three engines before M1. All requirements in a selected release are mandatory unless explicitly deferred by a recorded scope decision. Future features must not appear as available in paid-plan marketing.

## 3. Actors, permissions and ownership

### 3.1 Permission model

Authorization shall combine verified identity, organization membership, location assignment, product capability, action permission and resource state. No single frontend flag or organization-type field grants access. Being platform owner does not make a user the owner of every merchant's operational records.

| Actor | Allowed scope | Prohibited by default |
| --- | --- | --- |
| Platform owner | Approvals, SaaS billing operations, support access controls, platform health | Silent customer impersonation; changing customer money or viewing passwords |
| Business owner | Own business, subscriptions, team grants, policies and approved financial actions | Other organizations; direct alteration of immutable history |
| Location manager | Explicit assigned locations and delegated operating controls | SaaS purchases, ownership transfer, unrestricted other-location access |
| Cashier/accounts | Assigned bills, receipt recording, reconciliation, permitted exports | Role grants; unapproved refunds or stock adjustments |
| Kitchen staff | Required order details, preparation transitions and availability | Customer contact lists, receipts, subscription administration |
| Floor/delivery staff | Assigned service transitions and necessary delivery context | Price changes, refunds, unrelated room/member records |
| Reception | Assigned property's stays, guest-link issuance and permitted folio actions | Other properties; guest payment credentials |
| Mess member | Own plan, reservations, attendance, statements and feedback | Other members; staff dashboards |
| Restaurant/hotel guest | Own authorized session/order or active stay capability | Enumerating customers, rooms, orders or previous occupants |

| ID | Release | Requirement and observable acceptance |
| --- | --- | --- |
| IAM-01 | F0 | Staff and member login accounts shall use Supabase Auth only. Signup, confirmation, signin, signout and password recovery shall work without demo passwords or legacy auth fallback. An expired recovery link shows a recoverable error, not a permanently unexplained disabled button. |
| IAM-02 | F0 | Staff invitations shall be private, expiring, revocable and bound to a verified identity. Accepting twice creates one membership. Email text or editable signup metadata alone cannot grant a role. |
| IAM-03 | F0 | Every protected read, mutation, export, realtime subscription and background job shall enforce tenant and relevant location scope. A staff member assigned to A cannot access B by changing an ID or using an old URL. |
| IAM-04 | F0 | Grants, removals and suspensions shall take effect on the next server-authorized operation; cached UI permissions are not authority. The sole active owner cannot be removed. Ownership transfer requires verified acceptance and an audit event. |
| IAM-05 | F0 | Privileged platform and business-owner actions shall require MFA and recent reauthentication under a documented policy. Sensitive changes record actor, time, reason and target without recording secrets. |
| IAM-06 | F0 | Business membership and Auth identity shall be separate concepts. No automatic cross-business reassignment or email-only identity merge is allowed. Initial release may limit one business membership per identity with an explicit explanation; multi-business switching is X scope. |
| IAM-07 | F0 | Guest capabilities shall be narrowly scoped access tokens, not alternative operator accounts. Possessing a room/table label alone shall not reveal bills or create authenticated staff access. Private tokens shall be revocable, hashed at rest and excluded from logs/analytics. |

## 4. Shared platform and location lifecycle

### 4.1 Business onboarding

Signup → confirmed identity → owner creates business → pending review → platform approval → owner creates/configures first real location → explicit product trial activation → first real operation.

Pending businesses may complete setup and view approval status, but cannot take guest orders or purchase an operational subscription. Approval grants eligibility, not paid access. Staff invitations do not create additional businesses. Retrying bootstrap after a timeout must not create duplicate organizations.

| ID | Release | Requirement and observable acceptance |
| --- | --- | --- |
| PLT-01 | F0 | Onboarding shall collect business name, selected initial product, location, timezone and billing contact progressively. It shall create no fake messes, guests, members, orders or receipts. Test fixtures remain explicitly isolated. |
| PLT-02 | F0 | Owner/profile/business bootstrap shall be transactional or safely resumable with uniqueness constraints. A partial failure followed by retry leaves one owned business and one canonical set of system roles. |
| PLT-03 | F0 | Each workspace shall show the selected business, product and valid location. Persist only selection identifiers as preferences and reconcile against authorized server data at login, reload, location changes and permission changes. |
| PLT-04 | F0 | With zero accessible active locations, show “No location selected,” offer authorized setup and block location-specific operations. A failed location fetch shows an error, not a fabricated empty business or usable stale selection. |
| PLT-05 | F0 | Switching business/product/location shall cancel or isolate in-flight requests and clear incompatible selections. Cache keys include the relevant scope. A delayed response from A shall not populate B's screen. |
| PLT-06 | F0 | Product navigation and deep links shall follow actual entitlements and action scope, including all legacy POS, public QR and shared routes. A product selector shall not require signing out or creating another account. |
| PLT-07 | F0 | Location closure shall use active → closing → archived. Closing denies new business commitments but allows existing obligations to be fulfilled, settled, refunded or explicitly transferred. Open stays, meal contracts/credits, orders and balances appear in a closure checklist. |
| PLT-08 | F0 | Archival shall preserve audit, contracts, financial history and exports; revoke operational guest links; remove the site from active selectors; and reconcile all clients on refresh. Archive is blocked until obligations are resolved through recorded actions. Historical reports can explicitly include archived sites. |
| PLT-09 | F0 | Normal users shall not cascade-delete locations or issued financial records. Any later retention/privacy purge requires a separate reviewed policy and scoped auditable job. Restoring a site never silently reactivates old stays, contracts, guest links or subscriptions. |
| PLT-10 | F0 | Imports shall provide a preview, row-level validation, duplicate policy and commit summary. Retrying an import cannot duplicate members or opening balances. An import never sends customer messages without a separately confirmed action. |
| PLT-11 | F0 | Common screens shall retain the project's orange/navy theme, terminology and accessible components. Navigation must differ by job; colors alone are not product separation. |

## 5. SaaS subscriptions and commercial rules

### 5.1 Commercial baseline and unresolved packaging

The current catalogue is an existing pilot configuration, not proof of demand:

| Product | Starter/month | Growth/month | Current configured allowance |
| --- | ---: | ---: | --- |
| MessMaster | ₹999 | ₹2,499 | Starter: 150 active members/1 location; Growth: 500/3 |
| DineMaster | ₹1,499 | ₹3,499 | Starter: 30 tables/1 location; Growth: 100/3 |
| StayServe | ₹1,999 | ₹4,999 | Starter: 30 rooms/1 location; Growth: 100/3 |

Recommendation to validate: charge primarily per operating location/property, with a transparent capacity band; treat multi-location discounts as explicit packages. Table count is a poor measure of takeaway-business value and must not be the only restaurant capacity rule. Do not silently replace existing contracted allowances when changing the catalogue. Decision DEC-03 must be settled before new public pricing is published.

Core correctness, permissions, exports and audit are baseline features, not premium unlocks. Growth tiers must add delivered value such as automation, costing or multi-location control. Messaging usage, hardware, custom integrations and assisted migration have disclosed terms. No lifetime deals or unlimited human-support promise are assumed.

### 5.2 Separate commercial and operating states

Track organization approval separately from product subscription and payment-provider state. Recommended internal subscription states: not_started, trialing, payment_pending, active, past_due_grace, expired, cancelled. A cancellation-at-period-end flag preserves current paid access. Provider statuses map to these states through explicit tested rules rather than direct string copying.

Recommended trial: 14 days once per organization/product, starting when the approved owner explicitly activates a configured workspace. Recommended renewal grace: 72 hours after an unsuccessful renewal for a previously paid account; not after a new unpaid signup or ended free trial. Both durations are proposed contract decisions.

After expiry, deny new commercial commitments but preserve scoped history/export and controlled completion of previously accepted obligations. Completion may decrease an existing balance through collection/refund; it cannot create new items, stays, member renewals or unaudited charges. Security suspension is stricter: operational access is denied and any assisted closeout requires an audited support procedure.

| ID | Release | Requirement and observable acceptance |
| --- | --- | --- |
| SUB-01 | F0 | The server shall calculate per-product capabilities from a versioned plan, granted locations, authoritative period and business state. Changing browser price, plan or date cannot grant access. |
| SUB-02 | F0 | Trial activation shall be explicit and idempotent. Refreshing, changing plan, deleting a location or cancelling cannot reset its dates. Abuse across newly created businesses is reviewed without automatic identity merging. |
| SUB-03 | F0 | Checkout shall use an exact server-configured amount, currency, interval, product and provider plan mapping. Authorization success alone shall not create paid access; authoritative captured-charge evidence must match the correct customer subscription and period. |
| SUB-04 | F0 | Signed provider events shall be verified against raw request bytes, durably recorded and deduplicated. Reordered events cannot roll back a later state or extend the same paid period twice. An uncertain provider request is reconciled before retrying creation. |
| SUB-05 | F0 | Renewal failures shall expose their actual state, next action and grace deadline. Approved expiry/closeout policy shall be enforced consistently for staff, public ordering, jobs and integrations. Previously accepted orders must not disappear at midnight. |
| SUB-06 | F0 | Cancellation shall disclose effective date and future billing behaviour. Request, provider confirmation and effective cancellation remain distinct. Restarting a cancelled subscription requires an explicit new approved purchase flow, not reuse of an invalid provider object. |
| SUB-07 | F0 | Plan changes shall be versioned and preview amount, capacity, effective date and provider action. Initial changes may be support-assisted; never invent an unverified proration or mark a plan paid manually. Unsupported self-service controls remain unavailable. |
| SUB-08 | F0 | Capacity checks shall be server-side and race-safe. A new member/site/table/room that exceeds an active plan is rejected with an upgrade path. Downgrades cannot apply below current usage without a resolution plan. Existing obligations are never deleted to satisfy a limit. |
| SUB-09 | F0 | Count definitions shall be explicit: a member with a currently valid paid or approved-credit contract counts once, including temporary leave; archived/expired prospects do not. Rooms/tables count enabled operating resources; disabling occupied/open resources is blocked. Counts are scoped to the subscribed product and agreed package. |
| SUB-10 | F0 | SaaS invoices, credit adjustments, refunds and reconciliation shall be separate from merchants' diner/guest money. Test mode shall be visually identified and isolated from production; test events cannot activate live entitlements. |
| SUB-11 | F0 | Billing pages shall show actual plan, periods, invoices, cancellations and restricted-access reasons. Platform approval or a courtesy access grant shall never be displayed or counted as a captured payment. |

The implementation shall follow current provider verification guidance: [Razorpay subscription integration](https://razorpay.com/docs/payments/subscriptions/integration-guide/) and [webhook validation/testing](https://razorpay.com/docs/webhooks/validate-test/). These sources inform integration checks; the grace and closeout policies above are our proposed business decisions.

## 6. MessMaster requirements

### 6.1 Supported contracts, not one universal attendance bill

M1 supports two explicit contract types. Both store the accepted price, dates, location, meal windows, cancellation policy and policy version. Editing a plan template affects new contracts, not already sold ones.

| Contract | What the member buys | Attendance and skip rule | Initial boundary |
| --- | --- | --- | --- |
| Fixed-period access | Access to stated meal windows for an agreed period and fixed price | Attendance records usage; timely skips reduce preparation count but do not automatically reduce the fee or extend the end date | Optional financial adjustments require owner approval and a reason |
| Prepaid meal pack | A stated number of meal credits, valid until a disclosed expiry | A reservation holds a credit; redemption consumes it; timely cancellation releases it; a no-show after cutoff consumes it under disclosed terms | Credits are meal units, not transferable cash or an interest-bearing wallet |
| Pay-per-consumed-meal / institutional postpaid | A later invoice calculated from agreed eligible events and rates | Requires credit limits, rate snapshots and dispute handling | X; do not simulate this by modifying fixed-plan invoices |

A monetary prepaid wallet, refundable deposit, meal credit and outstanding invoice are different balances. M1 does not implement a general-purpose wallet. The owner may record cash/UPI/card collection with an explicit evidence status; this does not automatically prove a bank transfer.

**Implementation gate (16 October 2026):** the fixed-period portion of DEC-02 is approved. Meal-pack reservation, credit holds and no-show policy remain deferred and unapproved for implementation. MES-06 and MES-10 describe future requirements, not currently available features. MES-16 is a separate M2 costing/purchasing requirement. See [current release status](../implementation/CURRENT_STATUS.md).

### 6.2 Daily workflow and cutoff semantics

1. Publish a meal session with date, service window, menu, capacity and reservation cutoff in the location timezone.
2. Derive expected fixed-plan members from valid contracts and allowed weekdays, excluding accepted skips/leave. Meal-pack members explicitly reserve and hold credits.
3. At cutoff, freeze a versioned preparation list. Staff-approved guest portions and a separately labelled buffer are included; members must not be counted twice.
4. Produce the kitchen sheet, with diet/variant counts and minimum necessary personal data.
5. At service, redeem once against the member and meal session. A valid meal entitlement and physical attendance are distinct checks.
6. Record late walk-ins, actual prepared/served quantities, leftovers and operator cancellations explicitly.
7. Close the session, classify no-shows and post each credit consumption/release once. Resolve corrections through reversal events.

Cutoff is a precise server timestamp: requests received before it may change the base preparation list; requests at or after it require the late-change policy. An application restart must resume missed freeze/close jobs safely. Late approvals create a delta kitchen sheet, never silently rewrite the issued base sheet.

Preparation count = distinct eligible fixed-plan expected diners + confirmed pack reservations + approved guest portions + explicit buffer. It is a plan, not a guaranteed attendance prediction. Report reserved, expected, prepared, served and wasted separately.

| ID | Release | Requirement and observable acceptance |
| --- | --- | --- |
| MES-01 | M1 | Member records shall support a stable internal ID, optional verified self-service identity, contract history and opening-balance source. Phone/name duplicates prompt review, not automatic merging. Staff-created members need not all possess smartphones or email. |
| MES-02 | M1 | Contract creation shall snapshot the purchased rules, start/end dates, meal windows, credit quantity and price. Overlapping contracts for the same member/window must be rejected or explicitly scheduled; renewal shall not double-charge or double-entitle a meal. |
| MES-03 | M1 | Fixed-plan expected participation and pack reservations shall use separate rules described above. Approved account credit for an unpaid contract requires a named owner/manager policy; an unpaid signup does not silently become active. |
| MES-04 | M1 | Members or authorized staff shall request skips/leave before cutoff, with a visible result and effect on count/fee. Leave cannot silently refund a fixed fee, extend validity or release a past redeemed meal. Overrides require a reason and audit. |
| MES-05 | M1 | Meal sessions shall have unique location/date/window identities, bounded capacity and versioned published menus. Holiday or operator-cancelled sessions shall notify affected users and apply the recorded contract policy, never mark them as member no-shows. |
| MES-06 | M1 | **Deferred; meal-pack policy pending DEC-02.** Reservations and meal-credit holds shall commit atomically. Available credits equal issued minus consumed minus active holds minus expired/revoked unused credits, accounting for explicit reversals. They cannot become negative under concurrent reservations. |
| MES-07 | M1 | Cutoff jobs shall generate a stable preparation snapshot and replay-safe late deltas. A delayed job shall use event timestamps, not falsely accept late requests. Staff can inspect why a diner is included or excluded. |
| MES-08 | M1 | Redemption shall validate member, location, window, contract and previous redemption in one transaction. Two counters scanning simultaneously produce one redemption. A visible member QR alone cannot authorize staff operations or expose other member data. |
| MES-09 | M1 | Late arrivals and walk-ins shall follow visible availability rules. A fixed-plan member who skipped requires a recorded late admission; a pack member requires an available held/consumable credit; a non-member extra is a separate charge. No stock or entitlement is invented. |
| MES-10 | M1 | **Deferred; meal-pack policy pending DEC-02.** Meal-pack no-shows shall consume held credits once at session close under accepted policy. Operator cancellation releases unused holds, including after cutoff. Manual correction reverses the original event and cannot create duplicate credits. |
| MES-11 | M1 | Member statements shall separately show fixed fees, pack purchases, extras, receipts, credit notes and remaining meal units. Partial collections allocate to specific bills; invoices and receipts are not interchangeable. |
| MES-12 | M1 | Issued bills shall be immutable except controlled status changes. Amount corrections use linked adjustments; refunds distinguish requested, approved and actually returned funds. A paid bill cannot be “fixed” by deleting it. |
| MES-13 | M1 | Renewal and overdue queues shall show responsible staff, aging and next action. Initial reminders may be manually shared; automated messaging is not assumed. Bulk reminders require review and consent checks where applicable. |
| MES-14 | M1 | Owner and kitchen reports shall distinguish forecast, actual preparation, redemption, waste, receivables and cash received. Missing cost data is marked unknown; revenue minus incomplete costs is not labelled net profit. |
| MES-15 | M1 | Members shall see only their own contract, meal actions, history and balance through verified self-service access. Staff can serve members without phones. Linking a login to a member requires verified ownership or an audited invitation, not matching an unverified phone string. |
| MES-16 | M2 | Recipe/yield-based purchase suggestions, meal costing and supplier comparisons shall use actual units, stock and versioned costs. Suggestions remain reviewable; the platform shall not automatically purchase supplies. |
| MES-17 | M2 | Trial-meal follow-up, renewals, feedback and referral campaigns shall follow the growth and consent requirements in section 10. Referrals cannot issue cash-equivalent rewards before the qualifying paid event. |
| MES-18 | X | Tiffin delivery shall add route manifests, dispatch, proof/status of delivery, failed-delivery policy and delivery-linked billing. Attendance-only workflows shall not be marketed as delivery management. |

### 6.3 Worked examples

- **Fixed fee:** ₹3,000 for a stated month; two timely skips reduce expected quantities for those sessions. Amount due remains ₹3,000 unless an authorized contract adjustment is issued. A later plan-template price change does not alter this member's bill.
- **Meal pack:** 30 credits bought for ₹2,400; reserving lunch produces 29 available + 1 held. Timely cancellation returns availability to 30. Redemption or a policy-covered no-show produces 29 available + 1 consumed. Replaying the event changes nothing.
- **Operator failure:** kitchen cancels a reserved pack meal after cutoff. The credit is released once and the session is not a member no-show. Fixed-fee compensation is a separately recorded decision under the accepted contract.
- **Expired pack:** unused credits expire according to disclosed terms; reservations beyond validity are rejected. Expiry does not retroactively revoke a meal already redeemed. Unresolved holds must be finalized before expiring the unheld remainder.
- **Transfer to another location:** M1 requires an approved closeout/new contract with explained balances. X may add an atomic transfer workflow. Changing `location_id` on historical attendance is never a transfer mechanism.

## 7. DineMaster requirements

### 7.1 Operating policy

D1 supports dine-in and takeaway at a small independent outlet. Staff order entry and a working kitchen path are core; public QR ordering is an optional enabled channel, not a prerequisite to use the product. No mandatory diner account or phone number is required for an ordinary staff-recorded sale.

Order fulfilment and financial state are independent:

- Fulfilment: submitted → accepted → preparing → ready → served/collected; rejection/cancellation follows permitted branches with reasons.
- Payment: unpaid → partially_paid → paid, with separate refund and dispute records.
- Bill: draft → issued → adjusted/credited; an issued document is not rewritten to match the latest menu.

An order can be paid but not prepared, or served but not yet paid. Cancelling food is not confirmation that money was refunded. The kitchen processes line quantities; partial fulfilment must not mark an entire order served.

| ID | Release | Requirement and observable acceptance |
| --- | --- | --- |
| DIN-01 | D1 | Outlets shall configure tables, service hours, takeaway, menu channels and kitchen destinations. A static public table QR shall not expose the table's historical bills; a valid seating session or staff confirmation controls chargeable ordering. |
| DIN-02 | D1 | Menu items shall include server-authoritative prices, variants, bounded modifier groups, channel availability and owner-entered dietary/allergen information. Unknown allergen information must not be represented as allergen-free. |
| DIN-03 | D1 | The server shall validate selling location, menu revision, allowed modifiers, quantity, availability and charge policy before accepting an order. Stale price changes require a customer/staff reconfirmation; the browser cannot set the payable price. |
| DIN-04 | D1 | Accepted orders shall atomically persist lines, price snapshots, stock reservations where enabled and a durable kitchen-dispatch event. A timeout retry with the same request key returns the original result; a different payload under that key is rejected. |
| DIN-05 | D1 | Kitchen tickets shall identify order, channel, table/pickup reference, quantities, modifiers and promised time. Acceptance/preparation/readiness require assigned staff permissions; rejected items remain visible with reasons. |
| DIN-06 | D1 | Adding or cancelling items after acceptance shall create a versioned kitchen delta and financial adjustment. A preparation-stage cancellation requires manager approval and explicit waste treatment; already cooked portions do not automatically become saleable stock. |
| DIN-07 | D1 | Dine-in sessions shall support multiple orders against one table bill, guarded table transfer and disclosed split-bill allocation. An item quantity cannot be allocated twice; split payments and rounding must sum exactly to the issued total. |
| DIN-08 | D1 | Cashiers shall record cash, manual external payment evidence and integrated payments distinctly. Only provider-confirmed receipts carry a verified-online status. Partial payments, change due and refunds shall be separately recorded. |
| DIN-09 | D1 | Discounts, complimentary items, voids and refunds shall have per-role controls and recorded reasons. Discount stacking and maximum limits are explicit. Cashiers cannot silently change base menu prices to bypass approval. |
| DIN-10 | D1 | A shift shall record opening float, receipts by tender, approved cash movements, refunds, expected closing cash, actual count and variance. Prior-period corrections are adjustments, not silently edited closed shifts. |
| DIN-11 | D1 | Kitchen-display updates and print jobs shall expose pending, acknowledged and failed states. Retry may deliver an event again but not create another order. Reprints shall be marked; a failed printer must not be shown as successful delivery. |
| DIN-12 | D1 | Lost connectivity shall show a visible offline state. D1 may offer local drafts and a documented paper fallback, but shall not claim an unacknowledged draft is accepted or paid. On reconnect, staff reconcile uniquely identified paper/draft orders without duplicate tickets. |
| DIN-13 | D1 | Optional customer capture shall separate receipt delivery from marketing consent. Anonymous diners can pay normally. Reports show service times, item sales, tender variances and available contribution estimates without claiming unidentified diners are new customers. |
| DIN-14 | X | Aggregator synchronization, full offline multi-terminal sales, advanced reservations and delivery fleet management require separate integration and conflict-resolution specifications before being sold. |

### 7.2 Adoption gate

Before a D1 pilot, document the operator's actual printer, cashier hardware, peak concurrent terminals, connectivity and current software replacement requirements. If the buyer requires reliable offline sales or an aggregator integration we have not implemented, the product is not yet a fit. Do not hide this dependency in a sales demo.

## 8. StayServe requirements

### 8.1 Scope and guest trust

S1 is verified in-stay food ordering and service fulfilment. It is not a reservation system. Only authorized reception staff or a supported property-management-system (PMS) integration can activate a stay. A room number typed by a guest is insufficient proof of occupancy.

Each property chooses one settlement mode before a pilot:

1. **Standalone service folio:** StayServe tracks only in-stay service charges and collections. Reception reconciles it at checkout; accommodation remains elsewhere.
2. **PMS-posted service charges:** a supported connector posts charges to the hotel's authoritative folio. Posting acknowledgments, reversals and duplicate prevention are mandatory. Until a connector is implemented and accepted, this mode is unavailable, not simulated by an “integrated” label.

S1 may launch in standalone mode only with an operator who accepts the explicit handoff. PMS-dependent buyers must wait for the required connector. A CSV export/manual posting is labelled manual reconciliation, not live integration.

Stay status: active → checkout_pending → checked_out. Cancellation is allowed for an unused erroneous check-in under an audited rule. Room transfer retains the stay identity and charge history while revoking old room-specific capabilities.

| ID | Release | Requirement and observable acceptance |
| --- | --- | --- |
| STY-01 | S1 | Rooms shall have unique property-scoped identifiers and availability state. At most one active primary stay occupies a room in S1; concurrent check-ins cannot create two. Multiple occupants share the stay under a disclosed access policy. |
| STY-02 | S1 | Reception shall create/confirm a stay with arrival, expected departure, room and minimum necessary guest context. A booking reference is not an active stay. Manual and PMS-originated records retain their source. |
| STY-03 | S1 | Guest access shall use private, revocable stay-scoped capabilities or verified identity. A public room QR may start verification but cannot itself reveal a live guest folio. Link rotation and checkout invalidate prior access. |
| STY-04 | S1 | The guest menu shall show actual service hours, current prices, available portions, disclosed charges, expected fulfilment information and ordering-disabled reasons. AR is not required; standard photos/text and ordinary ordering work independently. |
| STY-05 | S1 | Order acceptance shall atomically validate active stay, product access, price revision, finite availability and a stable retry key. It shall snapshot the delivery room and still verify the current stay location before delivery. |
| STY-06 | S1 | Food orders shall progress through accepted, preparing, ready, out_for_delivery and delivered with assigned staff and timestamps. Failed delivery and rejection require reasons and an explicit financial outcome; they cannot silently disappear. |
| STY-07 | S1 | Guests shall see their own order status and request assistance. Staff shall see overdue/unassigned work using configurable service targets. These are operational targets, not guaranteed delivery promises. |
| STY-08 | S1 | The service folio shall separate item charges, adjustments, collections, refunds and settlement mode. Staff-recorded UPI/card payments shall not be presented as bank-verified. Open authorizations are not settled receipts. |
| STY-09 | S1 | Checkout shall reject unresolved orders and unsettled service balances. In standalone mode require settlement/refund completion; in PMS mode require acknowledged transfer of all applicable charges and no pending connector errors. An audited approved receivable transfer may be added only through an explicit future policy. |
| STY-10 | S1 | Room transfers and extensions shall preserve history, revalidate capacity and notify fulfilment staff. Historical delivery addresses remain snapshots; pending deliveries are re-routed explicitly. A new occupant can never inherit the previous stay's access or balances. |
| STY-11 | S1 | Connector failures shall show pending/retry/reconciliation states. A provider charge-post timeout cannot be resolved by blindly posting again. Local checkout is blocked when authoritative PMS settlement cannot be established. Applies whenever PMS mode is enabled. |
| STY-12 | X | Towels, housekeeping, maintenance and laundry requests may extend the same service queue with department-specific transitions, privacy and charging rules. Do not sell a full housekeeping or maintenance suite through one generic “request” button. |
| STY-13 | X | Breakfast packages and other room entitlements shall be imported or entered as explicit allowances and redeemed once. Until implemented, staff must not assume a room tariff means food is included. |

S1 must include its own kitchen/delivery controls. When DineMaster is also active at the property, both products may share kitchen infrastructure as specified next; their sales and charge ownership remain distinct.

## 9. Shared kitchen, inventory and money

### 9.1 One physical operation, explicit commercial ownership

A hotel restaurant can serve a dining table and a room from the same kitchen. Each request retains one source product and one commercial owner; both may create work in a common kitchen queue. Do not copy a StayServe order into DineMaster as another sale. A mess preparation batch is a batch plan, not hundreds of restaurant sale orders.

Ingredient inventory, available prepared portions and meal entitlements are separate units. For example, 5 kg of rice is not five servings and is not five member credits. Recipes may connect ingredients to expected yield, but an owner must approve units, conversions and recipe versions.

The first launch needs truthful finite serving counts and basic waste capture, not an entire procurement ERP. Advanced purchasing and ingredient-level costing can follow after daily operational records are reliable.

| ID | Release | Requirement and observable acceptance |
| --- | --- | --- |
| OPS-01 | F0 | Every commercial transaction shall carry organization, location, source product, source ID, currency and owning ledger reference. Cross-product kitchen execution shall preserve those identifiers. Combined reports shall not double-count shared fulfilment. |
| OPS-02 | F0 | Finite availability shall have a single authority for all enabled channels sharing a pool. Concurrent requests for the final portion create at most one successful reservation; totals and inventory effects commit atomically. |
| OPS-03 | F0 | Reservation, consumption, release, waste and adjustment shall be distinct stock events. Before-preparation cancellation releases a reservation; after-preparation cancellation requires explicit waste/recovery treatment. Cancellation cannot automatically replenish ingredients already used. |
| OPS-04 | F0 | Initial monetary transactions shall use INR. Price, discount, charge and configured tax snapshots shall be computed on the server in integer paise using a documented rounding policy. Refunds/credits reference original amounts. Each bill total must reconcile exactly with line totals and allocations; multicurrency conversion is excluded. |
| OPS-05 | F0 | Commercial ledger entries shall be append-only after posting, with linked reversals/adjustments. Receipts allocate to debts once. Refundable overpayments create an explicit liability, not extra sales. Concurrent cumulative refunds cannot exceed eligible received funds less prior successful refunds and pending refund reservations. Failed refunds release their reservation only after reconciliation. Credit notes reduce debt but do not themselves prove money was returned. |
| OPS-06 | F0 | Provider, manual external and cash receipts shall have distinct evidence types. A screenshot, reference typed by staff or browser callback alone is not bank confirmation. Reconciliation shall list duplicates, unallocated receipts, mismatches and unsettled refunds. |
| OPS-07 | F0 | Merchant customer payments and HospitalityOS subscription collections shall use separate credentials, ownership and ledgers. Initial merchant sales may use disclosed manual collection recording; integrated settlement to merchants requires separately verified merchant onboarding. Never pool client food-sale money in the platform's SaaS account by default. |
| OPS-08 | F0 | Customer-facing bill/receipt labels, numbering, seller information, charge disclosures and tax calculations shall be approved for the actual seller's jurisdiction and business configuration before paid use. Do not label an unreviewed document a compliant GST invoice. |
| OPS-09 | M2 | Ingredient movements shall track units, receipts, transfers, recipe issues, waste and counted adjustments with actors and source documents. Negative stock requires explicit configured policy; blind overwritten quantities are prohibited. |
| OPS-10 | M2 | Purchases shall distinguish ordered, received, returned, invoiced and paid. Supplier outstanding balances do not decrease just because a purchase order is marked delivered. Recipe cost estimates disclose missing or stale input costs. |
| OPS-11 | F0 | Every multi-step acceptance, redemption, ledger or stock action shall be transactional, or use a durable outbox and explicit reconciliation for external side effects. A notification/printing failure after commit must not roll back or recreate a valid sale. |

**HUMAN REVIEW REQUIRED:** seller tax/accounting treatment, document numbering, mandatory disclosures, invoice/credit-note treatment, privacy terms and retention schedule. This SRS specifies controls and review gates; it does not determine legal applicability or hardcode one tax rate for all merchants.

## 10. Customer growth and measurement

Growth features must improve the merchant's economics, not merely send more messages. Start with understandable rules and cohorts; neither AI forecasting nor a marketplace is required for initial sales.

| ID | Release | Requirement and observable acceptance |
| --- | --- | --- |
| GRO-01 | F0 | Every product shall capture a small owner action queue: upcoming renewals/dues for messes, open-order/payment exceptions for restaurants, overdue delivery/folio exceptions for hotels. Each item links to a permitted action and explains its cause. |
| GRO-02 | F0 | Pilot reporting shall record activation date, baseline period, data completeness and agreed business outcome. Dashboard numbers shall distinguish measured facts, estimates and missing data. Comparison periods must be selectable. |
| GRO-03 | M2 | Mess campaigns shall identify trial users, approaching renewals and lapsed members using explicit eligibility rules. Staff can inspect, exclude and approve recipients. Repeated jobs shall not resend the same reminder. |
| GRO-04 | X | Restaurant retention shall support consented direct reorder/return offers and margin-aware bundles. Anonymous visits are excluded from identified-customer retention denominators, not classified as new identified customers. |
| GRO-05 | X | Hotel upsell shall target relevant active stays and available services with disclosed prices. It shall not market unavailable packages or assert unmeasured gains in occupancy. |
| GRO-06 | F0 | Any enabled messaging channel shall store purpose, consent/source where required, opt-out, delivery state and usage cost. Transactional receipts and promotional campaigns remain separate. Bulk campaigns require preview, spending cap and authorization. Automation stays disabled until provider setup and policy review pass. |
| GRO-07 | M2 | Referral/loyalty rules shall define a qualifying paid event, reversal on refund, per-person limits, expiry and reward liability. Self-referral and replay are prevented; rewards are not recorded as extra revenue. |
| GRO-08 | F0 | Business reports shall support scoped export and metric definitions. Product value shall not be inferred from clicks, QR scans or message sends alone. |

### 10.1 Metric definitions

| Metric | Required definition and caution |
| --- | --- |
| Mess waste rate | Recorded unserved waste portions / prepared portions for comparable sessions; show unknown preparation counts separately. Not every unredeemed reservation is waste. |
| Meal contribution estimate | Allocated meal revenue minus recorded variable meal costs; disclose allocation method and missing costs. Not net profit. |
| Renewal rate | Members renewed within a configured observation window / eligible expiring members in that cohort. Show cohort size and window. |
| Receivables | Issued charges less allocated receipts and credits; aging follows due date, not login date. |
| Restaurant fulfilment time | Accepted-to-ready and accepted-to-served durations reported separately, including percentile and sample count. |
| Repeat-customer rate | Returning identified purchasers / identified purchasers in the declared period; show identity coverage. |
| Hotel service contribution | Service revenue less recorded variable costs per occupied room-night; do not use total available room-nights as occupancy. |
| Service completion | Completed eligible requests / accepted requests, with rejection/cancellation counts and elapsed time separately visible. |
| Platform MRR | Normalized recurring contracted revenue from qualifying active paid subscriptions, net of recurring discounts; exclude taxes, trials, setup fees and merchant sales. Track cash collections separately. |
| Customer churn | Paying business organizations lost in a period / paying organizations at its start; separately report product/location churn, gross revenue retention and expansion. |
| CAC/payback | Allocated acquisition cost / acquired paying customers; payback uses monthly contribution after direct service/support costs, not gross revenue. |

Customer growth experiments should compare similar cohorts or use an agreed holdout where feasible. Disclose discounts, channel costs and uncertainty. Do not promise increased profit because observed sales rose during a holiday or a seasonal peak.

## 11. Platform-owner administration

The platform owner shall operate the SaaS business from the admin panel without routinely editing database rows. Client approval, subscription entitlement and verified payment are separate decisions.

| ID | Release | Requirement and observable acceptance |
| --- | --- | --- |
| ADM-01 | F0 | The admin panel shall provide paginated tenant search, approval queue, business/product status and aggregate counts calculated over the actual scoped dataset, not only the first displayed page. |
| ADM-02 | F0 | Approve, reject, suspend and restore shall require explicit permission, reason and audit. The customer sees a suitable status and next action. Approval cannot fabricate a subscription payment; restoration cannot extend an expired period. |
| ADM-03 | F0 | Admin billing views shall show product periods, provider references, failed renewals, reconciliation issues and cancellation progress without exposing credentials. Displayed provider health must distinguish configuration present from verified working integration. |
| ADM-04 | F0 | Courtesy/troubleshooting access, if enabled, shall be a separately labelled, reasoned, time-bounded grant. It cannot modify captured payment history or count as paid MRR. |
| ADM-05 | F0 | Support shall have a ticket/reference and explicit tenant-scoped, time-limited access grant where customer data access is needed. Support actions are audited; impersonation, exports and financial mutations are disabled unless separately authorized. |
| ADM-06 | F0 | Admin shall expose failed jobs/webhooks, age of oldest unresolved issue, deployment health, backup evidence and incident status. An event marked “received” is not necessarily successfully processed. |
| ADM-07 | F0 | Subscription reporting shall show activation, paid conversion, overdue collections, cancellations, support effort and actual MRR definitions. Test/demo organizations and courtesy grants are excluded from paid-customer totals. |
| ADM-08 | X | Low-risk self-service approval may replace universal manual review only under a separately approved abuse policy, with manual escalation and an emergency disable switch. Do not silently enable it during initial pilots. |

Platform access is assigned to explicitly authorized verified identities; no public signup choice, hardcoded owner password or email-only check grants super-admin privileges.

## 12. Data model and external interfaces

### 12.1 Logical entities and ownership

This is a target logical model, not a migration script or instruction to rename existing tables wholesale. Reuse the existing React/TypeScript clients, Express API and Supabase Auth/Postgres where suitable. Start with clear modules in the existing application; microservices are not a launch requirement.

| Entity group | Ownership and important invariant |
| --- | --- |
| Auth identity, business membership, location role | Stable verified identity is distinct from a customer/member directory record; grants are explicit and scoped |
| Organization, location, location-product enablement | One owning organization; lifecycle and product access are independent fields |
| Product plan version, subscription, access grant | Contracted terms are immutable snapshots; promotional grants do not change provider payment facts |
| Member, contract, meal-credit ledger | Meal units and monetary balances are distinct; contract policies are versioned |
| Meal session, expected participation, reservation, redemption | Unique member/session coverage; credit holds and redemption protected by transactions |
| Dish, sellable item, modifier, price version | Reusable dish description does not imply one price or availability across every channel/location |
| Order, line, fulfilment event, kitchen dispatch | One source commercial transaction; immutable accepted price and quantity history |
| Room, stay, guest capability | Room is not identity; access is tied to one active stay and revoked on checkout/rotation |
| Bill/folio, adjustment, receipt, allocation, refund | Issued amounts are not destructively edited; balance is derived from auditable postings |
| Prepared stock pool, reservation, stock event | Finite shared supply cannot be oversold by independent product counters |
| Ingredient, unit conversion, recipe version, purchase | Later detailed costing; explicit units, source records and received-versus-paid state |
| Provider event, idempotent request, outbox job | Durable retry identity; event receipt and processing result tracked separately |
| Consent, message job, referral/reward | Purpose-specific contact permission, delivery evidence and liability/reversal history |
| Audit event, support grant, import batch | Actor, scope, reason, source and timestamps; no raw credentials or indiscriminate PII logs |

All tenant-owned relationships shall enforce consistent organization ownership, not merely independently valid foreign keys. A valid member from tenant A and valid location from B must not form a valid contract. Money stores currency plus integer minor units; meal credits store integer meal units; quantity conversions use defined precision. UTC instants and location timezone are stored distinctly from business service dates.

Financial reporting must preserve the distinction between cash received, bills issued, prepaid obligations, refunds and earned/allocated revenue. Recognition/allocation policies require accounting approval; selling a 30-meal pack must not simultaneously count its full receipt and each later redemption as additional revenue.

### 12.2 Interface requirements

| ID | Release | Requirement and observable acceptance |
| --- | --- | --- |
| INT-01 | F0 | New API contracts shall define request/response schemas, pagination, stable error codes and versioning. Business writes accept request IDs/idempotency keys where retry can repeat a side effect. Existing aliases must enforce the same authorization, not become bypasses. |
| INT-02 | F0 | State conflicts shall return an actionable conflict response, not silently overwrite concurrent edits. Client errors show a correlation reference without SQL details, secrets or another tenant's existence. |
| INT-03 | F0 | Scheduled cutoff, expiry, reminder and reconciliation jobs shall use durable identities, bounded retries and failed-job visibility. Multiple workers or process restarts shall not duplicate their business effects. |
| INT-04 | F0 | External payment adapters shall verify provider identity, mode, amount, currency and ownership. Lost callbacks shall be recoverable through reconciliation. Provider secrets stay server-side and are never stored in public client configuration. |
| INT-05 | F0 | Realtime channels shall enforce tenant/location scope and include event IDs or revisions. Clients must recover missed events by authorized resync; an open connection is not permanent permission after staff revocation. |
| INT-06 | F0 | CSV exports shall be scoped, access-controlled, resistant to spreadsheet-formula injection and auditable. Large exports run as bounded jobs with expiring authorized downloads. |
| INT-07 | X | Each PMS, printer bridge, accounting or messaging connector shall specify supported versions, authentication, retry semantics, reconciliation, costs and a tested fallback. Required printer/KDS operation is D1 scope; bespoke connectors are not implicitly included. |

OpenAPI schemas, database diagrams and endpoint-level designs are implementation deliverables derived from this SRS. Existing REST paths need not all be renamed in one risky migration.

## 13. Non-functional requirements

These are proposed launch targets. Infrastructure pricing/capability must be checked before promising availability or recovery terms to customers. Scale tests run in an isolated environment, never against a live customer database or by driving the user's laptop browser without permission.

| ID | Release | Requirement and acceptance evidence |
| --- | --- | --- |
| NFR-01 | F0 | Sensitive tenant tables shall have verified RLS policies; privileged server/database functions shall restrict callers and validate their scoped actor. Tests cover direct authenticated/anonymous DB access as well as API access. Service-role credentials never enter a client bundle. |
| NFR-02 | F0 | Public/auth endpoints shall enforce request-size limits, validation and rate limits; deployment shall restrict CORS/redirects, use appropriate CSRF protections and security headers, and redact credentials/tokens from logs. Threat-model guest token theft, ID enumeration, role escalation and replay before release. |
| NFR-03 | F0 | All production traffic and database connections shall use verified encrypted transport, with TLS 1.3 where required by the workspace standard and supported deployment paths. Any provider compatibility exception requires documented security review; certificate verification must never be disabled. |
| NFR-04 | F0 | Accepted financial and operational writes shall be durable before success is returned. Concurrency tests shall prove no double redemption, negative finite availability, duplicate charge allocation or duplicated source transaction. External delivery is retryable rather than claimed exactly-once. |
| NFR-05 | F0 | Proposed performance gate: p95 internal API response under 750 ms for scoped lists and 1.5 s for core transactional writes, excluding measured provider latency, at 20 requests/s for 15 minutes with 100 concurrent authenticated sessions. Test 100 synthetic tenants, up to 500 members each and 100,000 historical transactions; report hardware, query plans, p99, errors and cold-start behaviour. Product-specific bursts include concurrent final-portion/redemption attempts. |
| NFR-06 | F0 | Proposed availability objective: 99.9% monthly for core authenticated operations, with an agreed measurement point and exclusions disclosed before sale. Health probes and alerts shall detect failures; this is not a current SLA claim. |
| NFR-07 | F0 | Proposed backup targets: recovery point within 15 minutes and recovery time within four hours. Select infrastructure that actually supports them, or revise terms before a pilot. Demonstrate restore into an isolated environment and reapply/reconcile external payment events; backups alone are not restore evidence. |
| NFR-08 | F0 | Key workflows shall work on a 360 px-wide touch screen and desktop, with keyboard operation, labelled controls, readable contrast and visible validation. Test slow-network/loading/empty/error/expired-permission states. English first; strings must be localization-ready, with Hindi/regional-language scope validated by pilot users. |
| NFR-09 | F0 | Logs/metrics shall expose correlation IDs, latency, errors, failed jobs, delayed kitchen dispatch, webhook backlog and reconciliation mismatches without unnecessary personal data. Alerts shall have a named owner and documented response procedure. |
| NFR-10 | F0 | Collection, retention, access/export and deletion policies shall be documented for staff, members and guests. Preserve required financial/audit records under reviewed policy while handling eligible personal-data requests. Do not collect government IDs, card data or unrelated guest details without a justified reviewed need. |
| NFR-11 | F0 | Migrations shall be additive/compatible where possible, reviewed, tested with synthetic fixtures and have a forward recovery/rollout plan. Existing user data and product subscriptions shall not be silently reset or reassigned. |
| NFR-12 | F0 | Business-critical rules shall have unit and transactional integration tests plus two-tenant/ two-location denial tests. Test data shall use isolated environments or explicitly approved rollback fixtures. No broad destructive integration suite shall target pilot/customer data. |
| NFR-13 | F0 | Browser, printer and real email/payment user journeys shall receive manual acceptance evidence. For this workspace, the user performs browser/device tests unless they explicitly authorize automation; no heavy builds/load tests on their laptop without agreement. |
| NFR-14 | F0 | One documented root development command shall start the website, client, admin and API with clear port/error messages. Deployed guest URLs shall use reachable HTTPS, never laptop localhost. Environment secrets and test key exports stay ignored and redacted. |
| NFR-15 | F0 | Each release shall include supported workflows, limitations, known risks, support contact/hours and incident/rollback procedures. A feature shall not be advertised as production-ready solely because a frontend build passes. |

Backup retention duration, support response commitments and mandatory data-retention periods remain review decisions; the numerical recovery objectives do not settle those policies. Ordinary feedback is not a monitored emergency channel.

## 14. Acceptance scenarios and release gates

### 14.1 Critical scenario catalogue

The scenarios below are required acceptance designs, not a report that tests were executed. Each requirement also contains its own observable acceptance condition. Implementation tickets shall link the applicable requirement ID, test evidence, reviewer and release. Add negative/edge cases as design reveals them; this table is not a substitute for permission coverage on every endpoint.

| Test ID | Requirements | Given / when | Required result |
| --- | --- | --- | --- |
| ACC-01 | IAM-01, IAM-02, PLT-01, PLT-02 | Confirmed new owner retries setup after a lost response | One business; no sample locations; staff invite cannot create another business or owner role |
| ACC-02 | IAM-01 | Valid, expired, already-used and cross-device recovery links; then signin with the new password | Valid recovery can save; invalid links explain recovery; old credentials fail after the confirmed password change |
| ACC-03 | PLT-03, PLT-04, PLT-08 | Last usable location is archived, then refresh/relogin | No stale location label or location-dependent write; historical records remain accessible to authorized roles |
| ACC-04 | PLT-04, PLT-05 | Locations fetch fails, or A's response arrives after switching to B | Explicit failure or correctly scoped B screen; no false empty dataset or cross-scope rendering |
| ACC-05 | IAM-03, IAM-04, NFR-01, INT-05 | A-only staff attempts B's URL/API/export/realtime/direct DB access, then loses A access | All unauthorized access denied; existing connection cannot continue leaking A updates after revocation |
| ACC-06 | PLT-06, SUB-01 | Mess-only customer calls legacy restaurant/POS/public order routes | Only licensed mess capabilities are allowed; changing navigation or resource IDs cannot activate DineMaster |
| ACC-07 | PLT-07, PLT-08, PLT-09 | Owner closes a site with an active member contract, unpaid bill or open stay | Closure lists blockers; no cascade deletion; archival only after explicit resolution |
| ACC-08 | PLT-10, MES-01, MES-11 | Same member/opening-balance import is committed twice | One committed batch result; no duplicated debt, member or customer message |
| ACC-09 | SUB-02, SUB-03, SUB-10, SUB-11 | Trial is re-requested; checkout authorization succeeds without captured charge; test event reaches live handler | Trial dates unchanged; no fabricated paid access; test/live mismatch denied |
| ACC-10 | SUB-04, INT-04 | A valid renewal event is duplicated, delayed or delivered before an older failure event | One correct period/payment posting; no stale downgrade or duplicate extension; invalid signature rejected |
| ACC-11 | SUB-05, SUB-06 | Paid period expires while an accepted order exists; cancellation confirmation is delayed | New orders denied according to grace; existing obligation can close; billing UI shows actual cancellation state |
| ACC-12 | SUB-07, SUB-08, SUB-09 | Two requests create the last allowed capacity unit; customer requests downgrade below use | At most one creation succeeds; downgrade does not delete data or silently apply an impossible allowance |
| ACC-13 | MES-02, MES-03, MES-04 | Fixed ₹3,000 member skips two meals; owner edits future plan price | Existing fee/rules unchanged; kitchen count changes for eligible sessions only |
| ACC-14 | MES-05, MES-06, MES-07, MES-10 | Pack with one available credit receives concurrent reservations; job runs twice across cutoff | One credit hold; deterministic cutoff list; one no-show consumption or cancellation release |
| ACC-15 | MES-08, MES-09 | Two counters redeem the same member/session while a late skipped member requests entry | Exactly one normal redemption; late admission follows availability and an audited override |
| ACC-16 | MES-10, MES-11, MES-12 | Operator cancels after cutoff; a refund request times out | Correct credit/financial adjustment once; refund remains pending until actual completion, not simply marked paid |
| ACC-17 | MES-13, MES-14, MES-15 | Member views statements; owner views renewal and waste reports | Member sees only own data; due/collected/consumed amounts and missing cost/quantity data remain distinct |
| ACC-18 | DIN-02, DIN-03, DIN-04, OPS-02 | Buyer changes browser price/modifiers; two requests compete for the last portion | Invalid price/modifier rejected or reconfirmed; one accepted allocation; repeat key returns original order |
| ACC-19 | DIN-05, DIN-06, DIN-11, OPS-03 | Item cancelled during preparation and printer acknowledgment is lost | Approved delta and explicit waste treatment; no automatic raw-stock restoration; reprint not a second order |
| ACC-20 | DIN-07, DIN-08, DIN-09, OPS-04, OPS-05 | Bill is split across tenders, then partly refunded | Exact paise totals; no duplicated line allocation; refunds bounded by actual eligible receipts and approved authority |
| ACC-21 | DIN-10, DIN-12 | Network disconnects during acceptance and cashier later closes shift | Uncertain order reconciled by request ID; no fake success; closing variance remains explainable |
| ACC-22 | STY-01, STY-02, STY-03 | Two receptionists check in the same room; old occupant opens a saved link | One active stay; old link cannot access current guest records or place charges |
| ACC-23 | STY-04, STY-05, STY-06, STY-07, STY-10 | Room changes after order acceptance while delivery is pending | Order history preserved; staff confirm new destination; delivery states and exceptions remain attributable |
| ACC-24 | STY-08, STY-09, STY-11 | Checkout requested with open food order, balance or uncertain PMS posting | Checkout blocked with actionable reason; one authoritative posting after reconciliation; capability revoked on completed checkout |
| ACC-25 | OPS-01, OPS-02, OPS-11 | Table and room orders share a kitchen/stock pool; dispatch job retries | One commercial sale per source; one stock effect; both channels honour the same availability authority |
| ACC-26 | OPS-05, OPS-06, OPS-07, SUB-10 | Manual UPI reference is entered twice; platform receives a SaaS payment | Duplicate flagged; manual evidence not labelled bank-verified; merchant and SaaS ledgers never mix |
| ACC-27 | GRO-03, GRO-06, GRO-07, INT-03 | Referral payment is refunded; opted-out customer is in a retried campaign | Reward reversed under disclosed rule; no prohibited promotional send; no duplicate qualifying reward/message |
| ACC-28 | GRO-02, GRO-08, ADM-01, ADM-07 | Reports contain test accounts, courtesy grants and more tenants than one admin page | Paid totals exclude test/free grants; aggregate counts cover intended dataset; metrics expose denominators |
| ACC-29 | ADM-02, ADM-03, ADM-04, ADM-05, IAM-05 | Admin approves/restores a business and support grant expires | No invented payment/extended period; privileged actions require approved authentication; expired support access denied |
| ACC-30 | INT-02, INT-06, NFR-02, NFR-10 | Export contains formula-like input; user has insufficient scope; request errors | No spreadsheet execution path, scope leak, secret-bearing error or unnecessary logged personal data |
| ACC-31 | NFR-04, NFR-05, NFR-06, NFR-09 | Isolated target-load test plus stopped job worker | Report actual latency/error metrics; no invariant violation; backlog alert and safe recovery demonstrated |
| ACC-32 | NFR-07, NFR-11, NFR-12 | Isolated backup restoration and migration rehearsal | Measured recovery within agreed targets, financial reconciliation, no live-data test mutation |
| ACC-33 | NFR-08, NFR-13, NFR-14, NFR-15 | User manually tests phone/desktop, email, printer and reachable guest URLs | Usable core workflows with documented limitations; one-command development works; no unauthorized browser automation |

### 14.2 Release gates

**Approved first-pilot scope, 7 October 2026 (Suraj):** fixed-period MessMaster pilot; DineMaster and StayServe remain previews. This explicitly narrows the first pilot, not the full M1 baseline: meal packs and their reservation/cutoff/no-show workflows are deferred and must not be sold as included. Foundation security, financial integrity and the pilot gate below remain mandatory. Approval does not accept new prices, refund rules, expiry grace, support commitments or live activation. The [pilot scope and acceptance record](../operations/CLIENT_DEMO_AND_RELEASE.md) lists the demonstrated workflow, exclusions and still-open release gates. Preview checkout is blocked server-side; live MessMaster checkout is off by default pending acceptance. Existing payment obligations are not cancelled by this boundary.

- **Foundation gate:** complete F0 requirements relevant to the selected product; close critical tenant/identity/financial issues; approve commercial/privacy/tax policies; prove recovery and incident response.
- **M1 gate:** complete the member → contract → cutoff → redemption → statement → renewal workflow. Demonstrate both supported contract types, manual member service and money/credit separation. Complete ACC-01 through ACC-17 and applicable shared scenarios.
- **D1 gate:** prove order → kitchen → service → bill → collection on the buyer's actual supported hardware. Complete restaurant and applicable foundation/shared scenarios. An unsupported mandatory offline requirement blocks sale to that buyer.
- **S1 gate:** prove verified stay → order → delivery → correctly reconciled folio → checkout. Complete hotel and applicable foundation/shared scenarios. Required unimplemented PMS integration blocks that buyer, not just a small UI enhancement.
- **Growth gate:** release M2/X features only after measuring a repeated customer need, consent/cost controls and acceptance of the added workflow. Do not make M1 wait for payroll, AR, AI or a marketplace.
- **Pilot gate:** an operator agrees to named scope, limitations, support and pricing; test data is isolated; opening balances are approved; real-user manual acceptance is recorded; unresolved high-risk defects block paid activation.

Release evidence shall name environment, application/migration version, fixture scope, expected/actual result, reviewer and remaining limitations. “Build passed” and mocked tests are not substitutes for real email/provider/device acceptance.

## 15. Current project gaps and implementation sequence

### 15.1 Inspected gaps as of this review

The table below retains the original 2 October inspection as history; subsequent implementation has resolved parts of it. Use the dated updates in section 15.2 and the [8 October baseline and remaining-work register](../implementation/README.md#current-baseline-preserve-then-prove) before treating an old observation as a current defect. The companion plan is not fresh end-to-end certification.

This is a scoped source review, not a fresh end-to-end certification or a full security audit. Prior implementation documents include historical test claims and database counts; they must not be interpreted as current live-state verification.

The observations below record the review baseline. A subsequent 2 October implementation addressed identifier-only selection, empty/error guards, sample-free onboarding and destructive-deletion protection; consult the [location implementation record](../operations/LOCATION_FOUNDATION.md) for actual delivered scope and remaining bootstrap/archive acceptance. Requirement IDs and acceptance gates are unchanged.

The later [transactional onboarding and closure discovery record](../operations/TRANSACTIONAL_ONBOARDING.md) documents installed migrations 021/022, actual-schema rollback evidence and isolated concurrency tests. It distinguishes completed transactional creation from read-only closure discovery; full closing/archive acceptance remains open.

The subsequent [location-closing implementation record](../operations/LOCATION_CLOSING.md), also dated 2 October 2026, documents active → closing, serialized commitment guards and retention protections. Full contract/refund/transfer, MFA, expiry closeout and archival acceptance remain open. The requirements and decision IDs below are not changed by that partial implementation.

The 3 October [product workspace increment](../operations/PRODUCT_WORKSPACES.md) replaces organization-type navigation with URL-owned, subscription-verified workspaces and separates mess reporting from restaurant sales. Additional legacy/public entitlement gates are implemented. The baseline observations below remain historical; full action/location authorization and M1/D1/S1 release acceptance are still open.

| Observed project behaviour | Target requirements | Implementation priority |
| --- | --- | --- |
| [`authStore.ts`](../../apps/workspace/src/stores/authStore.ts) persists the active mess object; `setMesses` does not reconcile it. [`MessesPage.tsx`](../../apps/workspace/src/platform/locations/MessesPage.tsx) invalidates the list after deletion without synchronizing selection. | PLT-03, PLT-04, PLT-05 | First: correct source-of-truth selection and empty/error handling; manually verify reported refresh behaviour |
| [`auth.js`](../../apps/api/src/platform/identity/auth.routes.js) inserts sample outlets/messes during first owner provisioning. | PLT-01, PLT-02 | First: empty real onboarding with resumable setup; do not delete users' existing records as a shortcut |
| [`messes.js`](../../apps/api/src/platform/locations/locations.routes.js) attempts sequential destructive dependent deletes, including financial records, without checking every returned deletion error. | PLT-07, PLT-08, PLT-09, OPS-05 | First: replace normal deletion with transactional closure/archive and truthful failure handling |
| [`Sidebar.tsx`](../../apps/workspace/src/components/layout/Sidebar.tsx) chooses broad navigation mainly by organization type, not active product. | PLT-06, PLT-11, IAM-03 | Foundation: product/location-aware capabilities and purpose-built workspaces |
| [`server/index.js`](../../apps/api/src/index.js) mounts several legacy/shared/POS paths without the same product middleware as newer product paths. Detailed per-route authorization still requires review. | IAM-03, SUB-01, OPS-01 | Foundation: inventory every route, public write and database path; test deny cases, not only sidebar visibility |
| [`products.js`](../../apps/api/src/platform/subscriptions/products.js) permits reads after expiration but generally denies writes without trial/active access. | SUB-05, SUB-06 | Foundation: action-level closeout policy instead of a blanket GET/write distinction |
| Existing product documentation explicitly lists mess cutoff/reservation, legacy transaction hardening, staff scope and acceptance gaps. | MES-01 through MES-15; DIN-01 through DIN-13; IAM-03 | Do not treat catalogue feature text as completed functionality |
| StayServe has a distinct service-order/folio implementation, but not full accommodation accounting or a PMS connector. | STY-08, STY-09, STY-11 | Validate and harden existing workflow; publish only supported settlement mode |
| Razorpay configuration and test-plan work exist; successful current end-to-end payment activation is not established by this review. | SUB-03, SUB-04, SUB-10, ADM-03 | Verify test mode and provider reconciliation before selling automated paid access; do not expose private keys |

### 15.2 Delivery work packages

Fee-credit implementation update, 7 October 2026: [cancelled-contract owner adjustments](../operations/MEMBER_ADJUSTMENTS.md) append explicit fee reductions after cancellation takes effect, preserve original bills and receipts, cap subsequent collections and expose any member liability separately from returned funds. Installed migration 028 checks the reviewed balance and serializes credits/collections. Scope excludes active/legacy contracts, reversal and all actual refund execution/evidence. This advances MES-11/MES-12/OPS-05 without completing them or approving automatic refund/proration policy; DEC-11 and device acceptance remain release gates.

Service-cancellation implementation update, 6 October 2026: [owner cancellation](../operations/FIXED_MEMBER_CONTRACTS.md#owner-service-cancellation) appends an audited first-excluded service date, rejects retroactive/attendance-conflicting decisions and preserves purchased terms, debt and receipts. Installed migration 027 serializes attendance and cancellation. This is not a refund, fee-proration policy, cancellation reversal or completion of MES-12/OPS-05. Financial adjustments/returned-money evidence and DEC-11 review remain required.

Renewal implementation update, 5 October 2026: [fixed-period renewal workflow](../operations/FIXED_MEMBER_CONTRACTS.md#renewal-workflow-and-manual-checks) adds sequential contracts on the same member, rejects inclusive overlaps and checks service eligibility against each period's own funding. This advances MES-02/MES-03/MES-11 without converting legacy records or completing cancellation, adjustments, meal-session redemption or the full renewal queue.

Implementation update, 5 October 2026: [fixed-period new memberships](../operations/FIXED_MEMBER_CONTRACTS.md) applies Suraj's accepted fixed-period DEC-02 rules through immutable purchased terms and one bill, manager credit approval, full-collection activation and snapshot-based attendance guards. Migration 025 preserves legacy terms. Renewal, cancellation, historical conversion, pack credits and atomic meal-session redemption remain open; this is not full MES-02/MES-08/M1 acceptance.

Implementation update, 3 October 2026: [member collections and branch scope](../operations/MEMBER_COLLECTIONS.md) records installed migration 024, atomic/replay-safe manual receipts, partial-balance reporting, targeted location guards and the property-scoped StayServe board. This is partial progress toward IAM-03/IAM-04 and MES-08/MES-11/MES-12, not a replacement for contract snapshots, atomic redemption, full statements or the complete permission audit. Requirement IDs and policy decisions remain unchanged.

| Sequence | Deliverable | Done means |
| --- | --- | --- |
| 1 | Safe onboarding/location context and closure | No invented sample businesses, stale selected location or destructive normal location deletion; tests ACC-01, ACC-03, ACC-04, ACC-07 |
| 2 | Product capability model and role audit | One business can enable different products; scoped navigation and every API/DB access agree; ACC-05, ACC-06 |
| 3 | Commercial foundation/admin | Approval, trials, actual captured-payment access, expiry closeout, capacity enforcement, reconciliation and owner controls; applicable subscription/admin scenarios |
| 4 | M1 operational slice | Fixed/pack policies, cutoffs, credit ledger, atomic redemption, statements and manual renewal queues; ACC-13 through ACC-17 |
| 5 | Operational release assurance | Imports, data export, observability, backup restore, manual device/email/payment acceptance and buyer-approved invoice policy |
| 6 | Bounded mess pilots | Baseline/after evidence, support effort and actual paid renewals; fix workflow friction before broadening scope |
| 7 | M2 or D1, chosen from evidence | Additional features solve observed paying-customer needs; restaurant hardware and reliability gate completed before D1 sale |
| 8 | S1 buyer-qualified launch | End-to-end accepted stay/food/folio workflow; explicit standalone reconciliation or proven required connector |

Delivery estimates require a separate implementation breakdown after requirements approval. These are dependencies, not a promise that a broad platform can be finished within an arbitrary number of days. Reuse existing accepted components; avoid a new UI/backend rewrite purely to match document terminology.

## 16. Decisions requiring validation

### 16.1 Recommended plan differentiation

The following packaging is a hypothesis, not a change to `shared/products.json` or an available-feature announcement:

| Product | Starter: complete daily job | Growth: added value once delivered |
| --- | --- | --- |
| MessMaster | Contracts, counts/cutoffs, redemption, dues/statements, basic reporting | Approved reminder automation, meal costing, purchasing insight, multi-location oversight and referrals |
| DineMaster | Orders, tables/takeaway, kitchen, settlement, shift close, essential reports | Costing, consent-based retention and multi-outlet control; selected paid integrations explicitly quoted |
| StayServe | Verified stays, guest menu, food fulfilment, service folio, checkout | Implemented service extensions, consolidated property views and supported connectors, with integration/support costs disclosed |

A customer who needs a connector essential to safe settlement cannot be sold a cheaper unsupported plan and asked to “manage somehow.” Similarly, audit/security/export and correction of financial errors remain baseline capabilities, not Growth upsells.

### 16.2 Decision register

| ID | Decision / proposed default | Who or what validates it | Must be settled before |
| --- | --- | --- | --- |
| DEC-01 | First segment: hostel/PG mess operators with approximately 100–500 members in one reachable cluster | Suraj plus observed operator interviews and paid-pilot interest | Committing M1 sales/outreach positioning |
| DEC-02 | M1 fixed-period and meal-pack rules; no automatic fixed-fee skip refund; pack no-show consumes after disclosed cutoff | Pilot owners and member-facing terms; dispute examples | Contract/ledger implementation and import |
| DEC-03 | Existing organization packages versus recommended per-location pricing; active-member/table/room limits and tax presentation | Suraj, pilot willingness-to-pay and actual support economics | Publishing new prices or changing paid contracts |
| DEC-04 | Explicit 14-day trial after configured activation; 72-hour renewal grace only for previously paid accounts | Suraj and provider integration acceptance | Billing/entitlement implementation |
| DEC-05 | Existing-obligation closeout after expiry; stronger denial after security suspension | Suraj, security reviewer and support owner | Enabling expiry/suspension for real operations |
| DEC-06 | Initially manual platform approval; no database editing by owner; later risk-based self-service only if justified | Suraj and onboarding/support load | Public pilot signup |
| DEC-07 | Merchant receipts initially recorded manually; integrated merchant collection requires merchant-owned settlement configuration | Pilot operator, payment provider and accounting/security review | Advertising verified online merchant payments |
| DEC-08 | StayServe standalone service folio versus a named required PMS connector | Each hotel buyer and its current system capabilities | Accepting that hotel's paid pilot |
| DEC-09 | D1 supported printers and explicit online-first limitation | Real operator hardware and connectivity tests | Restaurant pilot commitment |
| DEC-10 | Message provider, consent wording, usage pricing, language and support hours | Pilot users, channel policies and privacy review | Automated outbound campaigns |
| DEC-11 | Invoice/tax treatment, refunds, retention, deletion, privacy and terms | Qualified accounting/legal/security reviewers as applicable | Issuing real commercial documents and paid launch |
| DEC-12 | Recovery, availability and performance targets fit purchased infrastructure and operating budget | Restore/load evidence and named operating owner | Customer reliability promises |
| DEC-13 | Import opening balances, financial cutover date and handling of existing test-looking records | Business owner signoff on specific records; no inference from names alone | Any live-data migration/cleanup |
| DEC-14 | One business membership per identity initially; later multi-business membership model | Actual multi-business buyer need and a scoped identity migration | Selling cross-business account switching |

Unresolved commercial preferences must not block safe foundation work such as stale-selection correction, isolation tests and removing sample-data creation. They must block the specific financial behaviour or customer promise that depends on them. Record accepted decisions and amendments in the change log; do not silently reinterpret previously purchased terms.

### 16.3 Deferred scope

AR/3D assets; AI demand forecasting; nationwide consumer marketplace; full hotel PMS/OTA/channel management; full PG rent/bed allocation; payroll/statutory HR; institutional subsidy contracts; route optimization; aggregator integrations; full offline multi-terminal POS; monetary stored-value wallets; lending; and custom accounting connectors are not initial requirements unless explicitly re-scoped.

### Change log

Decision delegation, 14 October 2026 — Suraj authorized Codex to write professional pilot policies and select strict product safeguards. [Pilot policies v1](../business/PILOT_POLICIES.md) records prospective fixed-contract/manual-receipt decisions, owner-only audited/MFA financial approval, liability-backed refunds and uncertain-outcome reconciliation. This authorizes implementation under those decisions; qualified DEC-11 legal/accounting/security review and release signoff remain incomplete. Existing purchases are not reinterpreted and mandatory remedies are preserved. No meal-pack financial policy, price change, live payment dispatch or financial backfill is approved by this record.

Decision acceptance, 5 October 2026 — Suraj explicitly approved the fixed-period portion of DEC-02: snapshot the agreed price, dates and meal entitlement; template edits affect future purchases only; skips do not automatically reduce fees or extend validity; unpaid access requires explicit named owner/manager credit approval. Implement fixed-period contracts first. Meal-pack reservation/no-show policies remain deferred and unapproved for implementation. Existing records must remain unchanged until a separately approved migration; this does not approve a financial backfill or reinterpret old terms. Pilot-facing terms and DEC-11 review remain release gates.

| Version | Date | Change |
| --- | --- | --- |
| 0.1 | 2026-10-02 | Proposed three-product business baseline; operating invariants, commercial separation, scoped releases, requirement IDs, acceptance scenarios, implementation gaps and decision register. Documentation only; no runtime or database change. |
