# HospitalityOS documentation

Start with the [current release status](implementation/CURRENT_STATUS.md): **0 of 35 parent work packages accepted** as of 16 October 2026. Documentation and passing isolated tests do not certify launch readiness.

Prepared by Codex, 2 October 2026. Start here when changing or operating the three subscription products.

## Authoritative documents

| Purpose | Document | Authority |
| --- | --- | --- |
| Buyer, outcome and commercial direction | [Business baseline](business/README.md) | Three subscription products; launch MessMaster first; prices remain pilot hypotheses |
| Required behaviour and acceptance | [Software requirements specification](requirements/HOSPITALITYOS_SRS.md) | Versioned requirements and decision register; proposed financial rules need recorded acceptance |
| Remaining implementation and AI handoff | [Completion plan](implementation/README.md), [35 work packages](implementation/TASKS.md), [traceability register](implementation/traceability.json) | All 123 SRS requirements assigned; current gaps, dependencies, invariants and acceptance, not completion claims |
| Production/sales stopping point | [Release acceptance gates](implementation/RELEASE_GATES.md) | Separate demo, fixed pilot, M1/D1/S1 and combined-release evidence and GO/NO-GO criteria |
| Repository and module boundaries | [Monorepo decision](architecture/decisions/0001-monorepo.md) | Four apps, shared packages, one API and tenant-isolated Supabase |
| Structural implementation status | [Restructuring record](architecture/RESTRUCTURING_STATUS.md) | Delivered changes and remaining SRS acceptance |
| Comment/documentation conventions | [Documentation workflow](architecture/DOCUMENTATION.md) | Authored handbook plus generated developer reference |
| Visual design | [Shared theme](architecture/UI_THEME.md) | Existing orange/navy theme |
| Startup and authentication | [Run and first account](operations/RUN_AND_FIRST_ACCOUNT.md) | Current commands and account workflow |
| Staff order retry recovery | [Saved requests and cancellation](operations/STAFF_ORDER_RETRIES.md) | Duplicate protection, lost-response recovery and safe cancellation before resubmission |
| Existing billing/order corrections | [Billing and order atomicity](operations/BILLING_AND_ORDER_ATOMICITY.md) | Payment/receipt integrity, atomic staff dispatch, monthly invoice retries and installed migration 033 |
| Workspace/API hosting | [Vercel deployment](operations/VERCEL_DEPLOYMENT.md) | Selected host, root routing, private configuration, preview verification and remaining connection |
| Production startup and menu images | [API startup and images](operations/API_STARTUP_AND_IMAGES.md) | Stable guest signing, explicit storage setup, bounded uploads and remaining hosted checks |
| Explicit account setup and recovery | [Resumable account setup](operations/RESUMABLE_ACCOUNT_SETUP.md) | Installed migration 029, progressive signup, owner billing snapshot and manual acceptance |
| Privileged client administration | [Admin MFA and access policy](operations/PRIVILEGED_ADMIN_ACCESS.md) | Installed migration 030; recent MFA, audited transitions, full-dataset pagination, limits and manual checks |
| Current implementation evidence | [Execution progress](implementation/PROGRESS.md) | Delivered slices, current tests and remaining parent-task acceptance |
| Client demonstration and first pilot | [Demo and release handoff](operations/CLIENT_DEMO_AND_RELEASE.md) | Approved fixed-period MessMaster scope, previews, walkthrough, source checks and still-open paid-launch gates |
| Location setup and reconciliation | [Location foundation](operations/LOCATION_FOUNDATION.md) | Implemented safeguards, manual checks and remaining lifecycle/bootstrap work |
| Signup transactions and closure discovery | [Transactional onboarding](operations/TRANSACTIONAL_ONBOARDING.md) | Installed migrations, verified retries and read-only checklist limits |
| Closing-state controls and retention | [Location closing](operations/LOCATION_CLOSING.md) | Audited transition, database guards, manual acceptance and archival limits |
| Manual member receipts and branch access | [Collections and location scope](operations/MEMBER_COLLECTIONS.md) | Installed atomic collections, retry rules, remaining balances and authorization limits |
| Fixed-period memberships and renewals | [Fixed contract workflow](operations/FIXED_MEMBER_CONTRACTS.md) | Frozen terms, date-specific paid/credit eligibility, sequential renewals and legacy preservation |
| Cancelled-contract fee credits | [Owner adjustments](operations/MEMBER_ADJUSTMENTS.md) | Original bills preserved, bounded credit notes, adjusted collections and unreturned member liabilities |
| Platform administration and billing tests | [Admin and billing guide](operations/ADMIN_AND_TEST_BILLING.md) | Operator workflow; configuration is distinct from successful payment verification |
| Staff access | [Staff onboarding](operations/STAFF_ONBOARDING.md) | Invitations and access limitations |
| Task and worker location checks | [Staff authority matrix](operations/STAFF_LOCATION_AUTHORITY.md) | Current HTTP location enforcement, scoped assignee/menu links, tests and remaining action/DB/realtime limits |
| Shared operating/merchant authority | [Shared guard and route matrix](operations/OPERATING_AUTHORITY.md) | Persisted role/policy grants, merchant-owner separation, scoped kitchen/report/dispatch paths and acceptance limits |
| App hosting | [Three-app deployment](operations/APP_DEPLOYMENTS.md) | Separate workspace/API, admin and static marketing projects, origins and public configuration |
| Product ownership | [Mess](products/mess/README.md), [Restaurant](products/restaurant/README.md), [Room service](products/room-service/README.md) | Current modules, target workflow and relevant requirement IDs |
| Product workspace separation | [Workspace implementation](operations/PRODUCT_WORKSPACES.md) | URL-owned workspaces, entitlement gates, non-mixed reporting and manual checks; not release certification |
| Verification | [Testing guide](testing/README.md) | Isolated checks and manual acceptance |

Files under `archive/` retain older commercial research and implementation reports. Their source-sale, six-month-trial, demo-login or production-ready claims do not define current behaviour. A record of earlier tests is not a fresh certification.

## Generate developer documentation

```sh
npm run docs:check
npm run docs:build
```

The generated handbook is `docs/generated/index.html`. TypeDoc combines selected source comments/types with the business baseline, SRS and operating guide. Generated output is ignored by Git; edit its source comments or Markdown, then regenerate. This initial reference covers shared product definitions/contracts, password-session verification and room-service contracts. It does not claim to document every legacy route.

Business requirements remain explicitly authored: a function signature cannot determine what the owner promised a member, which cancellation policy applies or how a subscription should be sold. HTTP documentation will use endpoint contracts/OpenAPI as routes are specified; TypeDoc function pages do not establish HTTP method, authentication, status codes or webhook behaviour.

## Change discipline

For implementation work, record the applicable SRS ID, actual behaviour, verification evidence and remaining gap in the ticket/review. Record accepted DEC decisions in the SRS before changing dependent financial policies. Keep architecture decisions short and dated. Keep examples synthetic and exclude private keys, customer records and operational secrets from documentation.
