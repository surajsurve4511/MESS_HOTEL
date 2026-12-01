# Implementation completion plan

Read the [16 October release-status snapshot](CURRENT_STATUS.md) first: **0 of 35 parent work packages accepted**. It separates implemented slices, test evidence, hosted database verification and pending application/device acceptance.

Prepared by Codex, 8 October 2026. Status: planning baseline, **not a production-readiness certificate**. This document describes remaining implementation and verification; it authorizes no deployment, live charge, data reset or new financial policy.

Execution has started under the owner's subsequent build instruction. Read the [current execution record](PROGRESS.md) alongside this original baseline: account/setup, privileged admin, customer status, session/cache isolation, request-log privacy, task/worker HTTP locations shared merchant/location authority and session-bound guest status/feedback slices are implemented, migrations **029–033 are installed and verified**, and parent tasks remain in-progress until their full/manual acceptance. Guest retry receipts also require current session scope. Orders/KDS now use bound API polling, with current server action hints and resource-bound mutation permissions. The anonymous-order-read, legacy-RPC, five-core-table and business-integrity proposals were installed together as migration 032 after owner authorization and hosted rollback rehearsal; see the [rollout evidence](../testing/restaurant-integrity-rollout.evidence.json). The register tracks slice evidence without granting production signoff. The subsequent [business-integrity corrections](../operations/BUSINESS_INTEGRITY_FIXES.md) fix eight implemented-flow defects and add atomic session-owned guest acceptance; their SQL dependency is installed, while compatible API/client deployment and manual acceptance remain unverified.

The 12 October [billing/order corrections](../operations/BILLING_AND_ORDER_ATOMICITY.md) and subsequent staff retry/lock-wait fixes are now **installed and independently verified as migration 033** on `axhuylprunsmngrmknwp`. The guarded installation repeated rollback rehearsal and validated the complete catalogue before commit. See the [installation evidence](../testing/billing-order-installation.evidence.json). Earlier rollout evidence remains historical and unchanged.

The [staff retry follow-on](../operations/STAFF_ORDER_RETRIES.md) adds installed durable request receipts and cancellation records. Its current API requires a saved request ID and a coordinated client update. Confirmation/creation authority rechecks after lock waits pass 163 native assertions. Database verification does not establish hosted application behavior: compatible API/client deployment and manual acceptance remain pending. Vercel is the selected hosting provider under the owner's delegated choice; the linked hosting project and public URL remain unresolved pending connection.

## Read this first

14 October execution update: migration **034 is installed and independently verified** after the owner's enable-and-verify instruction; see [installation evidence](../testing/restaurant-inventory-installation.evidence.json). All installed SQL through 034 is immutable. The subsequent [pilot policy decisions](../business/PILOT_POLICIES.md) are authorized for implementation under the owner's delegation; qualified DEC-11 review and release acceptance remain open. Earlier baseline/pending statements below are historical context and do not supersede this execution record.

Read the [business baseline](../business/README.md), the entire [SRS](../requirements/HOSPITALITYOS_SRS.md), this guide, the [task register](TASKS.md) and the [release gates](RELEASE_GATES.md), in that order. The SRS owns required behaviour; its accepted decisions own policy. This plan organizes delivery and does not replace either. Historical test reports are evidence for their original revision only.

The machine-readable [traceability register](traceability.json) assigns every functional/non-functional SRS requirement to one accountable work package. Acceptance scenarios often span several packages. A mapping means responsibility, **not completion**. Read the exact SRS text before implementing a mapped requirement, not just its short task description.

Coverage: **35 work packages; 123 requirements** (70 F0, 15 M1, 13 D1, 11 S1, 6 M2 and 8 X), linked to all 33 acceptance scenarios and all 14 decision records. Initial-release work occupies IMP-01–30; IMP-31–35 are deferred extensions. There is no reliable remaining-time estimate until package-level gaps and human decision/review availability are confirmed.

Keep one monorepo: shared identity, subscriptions, finance primitives, scope and infrastructure; separate MessMaster, DineMaster and StayServe workflows. Do not create three authentication systems or clone the same dashboard three times. StayServe must fulfil its own orders without requiring a DineMaster subscription. AR remains deferred.

## What we are finishing and why owners buy it

| Release | Buyer and job | Observable benefit | Boundary |
| --- | --- | --- | --- |
| Fixed-period MessMaster pilot | Hostel/PG mess owner managing contracts, attendance, collections and renewal | Explainable member eligibility, reliable dues and less collection/renewal administration | Narrow approved pilot, not full M1; no meal packs or automated cutoff/no-show promises |
| Full MessMaster M1 | Mess owner and kitchen running daily member service | Explainable preparation counts, one redemption per entitlement, accurate statements and renewal work | Fixed contracts **and** approved meal-pack/session rules, member self-service and operational reports |
| DineMaster D1 | Restaurant owner, cashier and kitchen | Orders reach kitchen, changes stay traceable, bills and shift cash reconcile | Online-first tables/takeaway; supported tested printers; not full offline POS or aggregator operations |
| StayServe S1 | Reception, kitchen and delivery staff | Verified guest orders delivered to the right room and service charges resolved before checkout | Food-service folio, not hotel booking/PMS replacement; standalone or an explicitly accepted PMS connector |
| M2 / X | Existing customers with measured demand | Cost control and consented growth, then separately qualified extensions | Not blockers to initial M1/D1/S1 sales unless separately promised and approved |

Paid conversion, waste reduction and profit improvements must be measured, not guaranteed. Capture a baseline and compare the same scope/period with data completeness visible. The business target of ten paying customers renewing for three cycles is a commercial validation milestone, not a test an AI can manufacture or a prerequisite for the first legitimate sale.

## Current baseline: preserve, then prove

The working tree already contains substantial changes; it is not a clean, tagged release. This review inspected maintained requirements/operating records and relevant source paths. It did not execute a new full runtime, penetration, provider or restore acceptance suite. “Partial” below means useful implementation exists but the full requirement group is not certified.

| Area | Existing implementation worth preserving | Remaining gap / evidence needed |
| --- | --- | --- |
| Demo and navigation | Read-only synthetic `/demo`, honest preview labels, real enquiry email, shared orange/navy UI and product-owned workspace routes | User-run device/accessibility checks; demo is not proof of authenticated workflows |
| Identity and onboarding | Supabase-only account/recovery, private invitations, transactional bootstrap and organization approval | Full role/DB/realtime matrix, revocation, accepted ownership transfer, privileged MFA and recent reauthentication |
| Location lifecycle | Reconciled selection, closure checklist and active → closing protections | Archival is deliberately unavailable (`ARCHIVAL_NOT_READY`); prove financial/contract obligations can resolve before enabling it |
| Fixed-period contracts | Frozen purchase terms, named credit approval, sequential renewals, manual collections, prospective cancellation and bounded fee credits | Refund completion/corrections, complete statements, imports, member self-service and full M1 session engine |
| Adjustments | Migrations 027–028 preserve original terms/receipts and expose owed member balances | A fee credit is **not returned cash**; no complete returned-refund/reversal workflow or safe archive yet |
| SaaS billing | Explicit activation, server/provider checks and checkout release policy | Durable reconciliation, mode isolation proof, capacity/downgrades, approved expiry/closeout, invoice/refund completeness and live acceptance |
| Restaurant / room service | Product routes, table/order/room/folio screens and some shared operations | Complete atomic order/stock/dispatch/payment workflows; printer/offline, room-transfer and checkout acceptance |
| Platform administration | Client approval and subscription views | Complete pagination/aggregate metrics, MFA/audit, time-limited support scope, actionable provider/job/recovery health |
| Verification | Prior handoff reports 550 isolated tests and frontend typechecks; source/docs checks and generated handbook | Historical evidence only; no fresh deployment, restore/load, real payment, hardware or device acceptance in this documentation pass |

The original documentation review recorded installed migrations through **028**; subsequent execution installed and verified **029–033**. Recheck actual deployment state before adding the next migration; 033 and all 37 earlier SQL files are installed and immutable. Do not edit installed SQL or reinterpret legacy purchases. Read the [execution record](PROGRESS.md), [fixed-contract](../operations/FIXED_MEMBER_CONTRACTS.md), [adjustment](../operations/MEMBER_ADJUSTMENTS.md), [closing](../operations/LOCATION_CLOSING.md) and [demo](../operations/CLIENT_DEMO_AND_RELEASE.md) guides before changing those flows.

## Delivery sequence and dependency rules

The dependency list in `traceability.json` is an execution DAG for implementation, not a claim that later tests can omit earlier packages. A shared package is accepted once per release revision and retested for every newly enabled channel. Later product work can be developed in isolation, but cannot bypass the current Mess-first sales boundary.

1. **Foundation and fixed-pilot completion:** resolve applicable decisions; complete IMP-01–12, the source-ownership portion of IMP-13, IMP-14, the fixed-period portion of IMP-17–18, and IMP-27–30. Verify or disable all other reachable mutation paths. IMP-13 finite availability is required if offered/enabled; otherwise prove it is disabled and do not sell it. Pilot exclusions must follow the explicit profile below, not an AI's judgement about inconvenient tests.
2. **Full MessMaster M1:** complete remaining fixed/session/pack/self-service work IMP-13–18 and retest all F0 packages. Obtain approval for the still-unapproved meal-pack part of DEC-02 before implementing its financial/no-show policy.
3. **DineMaster D1:** complete IMP-19–23 using shared foundations; run table, kitchen, cashier, printer and reconnection acceptance. Enable paid checkout only after this product's signed gate.
4. **StayServe S1:** complete IMP-24–26 with its own fulfilment controls; qualify standalone versus a named PMS per buyer. Prove shared-kitchen invariants if Dine and Stay run together. Enable paid checkout only after this product's signed gate.
5. **M2 / X:** IMP-31–35 are tracked future scope; discovery, decisions and additional acceptance are required. No feature advertising until its own verified release.

IMP-30 supplies the test/migration/release harness early and closes the release last; it does not depend on “all packages complete” merely to begin. The final gate still requires every applicable package accepted. The same applies to early observability/restore work in IMP-29.

Dependencies permit incremental development, not premature integration signoff: reaccept full M1 contract/session/statement/report packages after IMP-16 supplies pack behaviour; reaccept location closure, capacity, authorization and financial reconciliation after every new product is enabled. A fixed-only accepted slice does not mark the whole full-M1 package accepted.

### Explicit fixed-period pilot profile

The owner approved this **scope**, not production readiness or exemption from F0. The pilot includes verified owner/staff accounts, admin approval, one-business identity semantics, product/location access, fixed-contract purchases and renewals, documented paid/approved-credit eligibility, attendance, manual receipt evidence, prospective service cancellation, fee credits, statements and practical renewal/dues work. Safe correction/refund handling and location closure must be completed before selling workflows that create those obligations.

Exclude meal packs, automated reservation/cutoff/no-show processing, tiffin dispatch, restaurant/hotel operational sales, AR, automated campaigns, integrated merchant collections and advanced costing. Server-disable excluded entry points; hiding a navigation item is insufficient. Explain staff-assisted member service and any unavailable self-service/session functions in the pilot agreement. No “full MessMaster M1” claim is allowed while MES-04–10 or MES-15 acceptance is incomplete.

Before go-live, produce a **per-requirement applicability matrix** for the pilot from this register. F0 safeguards for enabled workflows are mandatory. An inactive product-specific feature may be `NOT APPLICABLE` only with its reason, server-disabled path proof, scope wording and reviewer approval. Existing obligations in a disabled product still need a migration/closeout decision; switching a flag must not strand data or stop necessary cancellation/webhook processing. If there is no valid scoped exclusion, the requirement blocks release.

## Cross-cutting integrity contract

Every work package must preserve all of these, even where another task owns the primary implementation:

- **Authority:** authenticate Supabase identity; independently authorize business, product, location, action and current resource state at the server/DB boundary. Browser roles, organization labels, email strings and editable metadata grant nothing. No privileged operation through a guest token.
- **Transactional state:** commit state transition, immutable financial/stock effects, uniqueness/idempotency record and required outbox event together. Use locks/constraints for contention, not read-then-check in JavaScript. A repeated key with different payload conflicts; a retry returns the original scoped result. Specify key retention, identity, and concurrent in-progress behaviour.
- **External uncertainty:** persist request identity before dispatch. Timeout means pending/reconcile, not failed-and-create-again. Durable inbox/outbox workers may deliver more than once; handlers are idempotent. Never promise exactly-once network delivery.
- **Money:** integer INR paise, server calculations, frozen price/tax/rounding snapshots. Immutable issued records and linked reversals/adjustments. Bill, allocation, receipt, fee credit, refund reservation and returned refund are distinct. No negative available credit or refund beyond eligible received money. Never mix SaaS revenue with merchant receipts.
- **Time:** persist instants consistently and explicit location timezone; purchased service dates/windows are immutable terms. Test boundary days, end-date inclusion, midnight, delayed jobs and event timestamp ordering. Existing fixed workflows use India service dates; do not silently reinterpret them while adding timezones.
- **History:** closing/expiry stops new commitments according to approved policy but preserves authorized closeout. Archive is a state transition after obligation resolution, not deletion. Historical menu, room, contract and tender snapshots remain attributable.
- **Scope and UI:** keys/requests/realtime include scope and revision; stale responses never populate another site. Loading, empty, forbidden, conflict, offline and failure are distinguishable. Hide inaccessible data immediately; UI affordances do not replace backend checks.
- **Product ownership:** one commercial source/ledger owner for each sale. Shared kitchen/stock execution cannot create a second sale or require a second product licence for a product's own basic fulfilment.
- **Safety:** preserve user changes and legacy data; no backfill/reset/import from inferred consent. No secrets or member/guest records in documentation, logs, screenshots or test fixtures. Never disable TLS verification.

## Decision gates: do not invent business policy

Use the SRS DEC register as the authoritative text. Record decision date, approver, policy version, affected contracts, effective date, member-facing wording and migration impact. An unanswered decision blocks only dependent behaviour, not safe independent work.

| Decisions | Current boundary / required next evidence |
| --- | --- |
| DEC-01 | Mess-first segment approved as direction; operator interviews/observations and willingness-to-pay still need evidence |
| DEC-02 | Fixed-period portion accepted 5 October; pack expiry/no-show/refund rules need explicit acceptance before that implementation |
| DEC-03 | Catalogue prices/capacities are hypotheses; approve package unit, limits, tax presentation and margin/support economics before offers |
| DEC-04–05 | Existing explicit trial is not approval of every proposed grace rule; approve renewal grace, expiry closeout and security suspension separately |
| DEC-06 | Manual platform approval is current; approve any later change, never silently auto-approve all clients |
| DEC-07 | Manual merchant evidence first; merchant-owned payment integration needs separate provider/accounting/security acceptance |
| DEC-08–09 | Qualify hotel settlement/PMS and restaurant printer/connectivity requirements per pilot before promising compatibility |
| DEC-10 | Provider, consent, usage limits/cost, language and support hours before outbound automation |
| DEC-11 | Qualified review of tax/invoice/refund/privacy/retention/terms before real commercial documents or paid launch |
| DEC-12 | Named operator and funded performance/availability/recovery targets, proven by isolated tests |
| DEC-13 | Specific-record opening balances and cutover signoff before any import/backfill/cleanup; old permission to delete test data is not blanket current permission |
| DEC-14 | One business per identity initially; cross-business switching remains separately scoped identity work |

## Instructions for the next AI implementer

1. Read repository rules and the current files, not only this plan. Inspect `git status`; preserve unrelated changes. Read the exact task's SRS, ACC and DEC entries, module READMEs, shared contracts and migration history. Audit old route aliases too.
2. Select the earliest dependency-ready task in the approved release. Before coding, record actual existing behaviour, missing behaviour and decisions. Reuse correct code; task ownership does not imply replacing its entire module. Split large tasks into reviewable vertical slices without dropping parent acceptance.
3. Specify state transitions (actor, preconditions, transaction/locks, side effects, idempotency, conflict response), data migration/recovery, API schemas and UI states. Define negative/race tests before implementation. Update shared contracts and OpenAPI with runtime behaviour; generated docstrings alone are not business documentation.
4. Implement schema/transaction + authorization + API + UI + tests + operating docs together. Prefer additive forward migrations. Inspect actual installed versions before choosing a filename or requesting application. Do not apply remote migrations or manipulate live accounts without appropriate scoped authority.
5. Use synthetic fixtures in isolated environments. Run focused tests sequentially; keep Node memory bounded. Do not run broad database tests, heavy builds/load tests, automated browser tests or screen/cursor control on this laptop. User performs manual device, inbox, printer and payment journeys unless they explicitly approve another method.
6. Record commands, revision, environment, fixture scope, result and private evidence reference. Mark unavailable tests `NOT RUN`, never pass by inspection. Update task status and applicability without changing SRS to fit incomplete code. Keep public docs free of private data and credentials.
7. At handoff, state what changed, what was verified, what remains, required manual steps and the next dependency-ready task. Stop when the selected release's signed gates pass; do not expand into M2/X to make an endless project.

Task status lifecycle: `needs-verification` (baseline) → `ready` (decisions/dependencies resolved) → `in-progress` → `implemented-unverified` → `accepted`. `blocked` names a specific decision/dependency and owner. `deferred` means deliberately outside initial releases. An accepted task must link evidence for its exact revision; code existence, old test counts and AI confidence are not evidence of current acceptance.

### Required task handoff record

```text
Task / SRS IDs / release profile:
Revision + migration/config versions:
Baseline gaps / accepted DEC policy references:
Changed files + schema/API/state-transition summary:
Scope, money, idempotency and concurrency protections:
Tests: command or manual scenario / environment / expected / actual / evidence:
Migration rehearsal + forward recovery:
Manual checks still NOT RUN:
Known defects / scope exclusions / operational consequences:
Status / reviewer / next task:
```

## Definition of completion

The stopping point is **not** “all pages exist”, “tests are green” or “checkout flag enabled.” It is the signed, revision-specific [release acceptance gate](RELEASE_GATES.md) for the chosen profile: applicable features complete, policies approved, integrity and manual journeys passed, production configuration and recovery proven, and honest sales/support material ready. Until then, use “demo”, “preview” or “pilot candidate” accurately. The full initial three-product project is complete only when M1, D1 and S1 each pass and their enabled shared-operation combinations pass together; M2/X remain a separate roadmap.
