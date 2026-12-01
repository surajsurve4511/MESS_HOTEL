# Audit remediation — 16 October 2026

This records the first repository fixes against the supplied audit. It does not certify production readiness or validate all 68 findings. Existing working-tree changes were preserved.

## Changes

- Removed deprecated `xss-clean` from Express and removed its dependency and transitive `xss-filters` package. Route input validation and security headers remain in place. This removal does not establish that every route has complete schema validation or that the audit's claimed Unicode corruption occurred.
- Removed the unused Stripe SDK and updated the lockfile. Historical Stripe migrations and schema columns remain intact to preserve database migration history.
- Disabled `check-db.js` and `migrate_credits.js` before any database imports or mutations. They now exit unsuccessfully with migration guidance. Disabled the unused `apps/api/src/db.js` adapter, which previously permitted unverified TLS. Retaining explicit failure entry points prevents older instructions from silently invoking legacy database operations.

## Verified corrections to the supplied report

- The named `.env` files and key CSVs are not currently tracked. A Razorpay key CSV path appears in reachable Git history (`3246814`, `e4bc418`). Ignore rules do not remove that historical exposure. No credential values were printed or copied into this report.
- Current location routes reject permanent deletion (`LOCATION_DELETION_DISABLED`), direct active-state changes (`LOCATION_LIFECYCLE_REQUIRED`), and premature archival (`ARCHIVAL_NOT_READY`). The old issue describes behavior that the current routes already block. Temporary business suspension remains a separate product requirement; enabling archival is not its remedy.
- Deployment instructions already specify API origins, same-origin API URLs, and Supabase Auth redirect configuration in `docs/operations/VERCEL_DEPLOYMENT.md`. Hosted values were not inspected or changed.
- A publication credential/path check already exists and is run by CI. It checks candidate files, not full Git history.

## External actions still required

Treat credentials reproduced in the supplied audit as disclosed. Rotate or revoke the exposed Razorpay credentials, Supabase administrative credentials, database password, and guest session signing secret through the relevant provider/environment controls. Coordinate replacement across deployed services and local private configuration. Signing-secret rotation invalidates outstanding guest capabilities; verify the guest session restart flow afterward. No provider credential has been rotated by this change.

Removing files from the current tree or rewriting history does not revoke credentials. Historical cleanup, if needed, requires a separately coordinated repository operation; no history was rewritten here.

The remaining report items require individual validation. Legal terms need owner-reviewed content; real-device acceptance and live provider verification cannot be inferred from mock test counts. No live checkout flag, RLS architecture, hosted configuration, or release certification was changed.

## Validation

- API unit suite: 36 files, 1,057 tests passed (mock/unit coverage).
- Production startup checks: 4 passed, including no network activity on import and missing-secret rejection.
- Publication guard: 5 tests passed; candidate-file scan passed.
- Both retired command-line entry points printed the retirement message; source contains no database imports.
- `git diff --check` passed.

Startup and publication checks initially encountered sandbox subprocess restrictions; they passed when rerun with approved execution outside the sandbox. No real database, payment, browser/device, or deployed environment was tested.

## Second batch — admin deployment and inactive-location guidance

- Fixed the admin API resolver: hosted defaults now use `/api`; explicit production URLs must use HTTPS without loopback addresses, embedded credentials, query strings or fragments. Development retains the port-3001/LAN behavior. The error message now references deployment configuration rather than assuming a local server.
- Added `apps/admin/.env.example` and an app-root Vercel configuration for the static admin SPA. Added `docs/operations/APP_DEPLOYMENTS.md` covering three separate projects, API CORS, auth configuration, domains, public build variables and static website output. A separately hosted admin must explicitly configure the workspace HTTPS API URL; its SPA fallback is not an API proxy.
- Fixed the workspace empty state when authorized locations exist but are inactive: it explains that records remain and directs owners to review existing locations. Staff receive access guidance. No operational access or location lifecycle restrictions were changed; temporary suspension/resumption is not implemented by this presentation fix.
- Documented guest QR ordering and its guest-payment/manual-acceptance limitations in the restaurant product guide. Updated the restructuring dependency note to reflect the first batch.

Validation: 7 admin checks and 35 workspace URL/location tests passed. Admin and workspace application TypeScript checks passed. Documentation/register checks, source import/boundary checks and `git diff --check` passed. These were local tests; no deployment, DNS, provider configuration or browser/device verification was performed.

## Third batch — stale marketing code, blueprints and release clarity

Audit references: MED-10, LOW-11, DOC-01 through DOC-04; clarification of HIGH-03 and HIGH-05.

- Archived all ten confirmed-unreferenced marketing components under `archive/website-components`, with a historical-source notice. Active pages and routes were preserved.
- Verified all three copies of each v1/v3 text blueprint were byte-identical. Preserved one unchanged original of each under `archive/source-blueprints`; replaced the six former copies with explicit supersession notices and current-requirement pointers.
- Added `docs/implementation/CURRENT_STATUS.md`, linked prominently from the root README, documentation index, implementation plan and testing guide. The dated snapshot reports 0 accepted / 7 in-progress / 23 needs-verification / 5 deferred parent packages, and distinguishes mock checks, native SQL tests, dated hosted verification and real application/device acceptance.
- Marked MES-06 and MES-10 as deferred pending meal-pack policy directly beside their requirements. Preserved the approved fixed-period policy and all existing requirements. Corrected the supplied audit's grouping of MES-16: it is M2 purchasing/costing, not meal packs.
- Recorded the actual checkout-policy distinction: configured MessMaster test checkout can operate with the live flag disabled; live sales require explicit enablement and credentials. Hosted values and provider behavior were not verified or changed.

Validation: all 17 existing website checks passed; website TypeScript check passed; documentation/register, source import/boundary and whitespace checks passed. No full website build, browser/device test or hosted operation was performed. No existing evidence result or task acceptance status was changed.

## Fourth batch — concrete tenant-boundary and recipe-deletion fixes

Audit reference: CRIT-04, partially addressed through a confirmed route-level finding; the administrative-client/RLS architecture remains open.

- Dish create/update previously accepted recipe ingredient IDs without verifying ownership. Both now verify every supplied ID within the authenticated organization before mutation, reject missing/foreign ingredients uniformly, fail closed on lookup failures and reject duplicates.
- Recipe persistence errors and final creation read failures now return an error instead of a false success. Multi-request recipe writes remain non-atomic and can partially commit; no rollback is claimed.
- Final dish deletion now repeats the organization filter. Removed the preliminary recipe deletion so a blocked parent deletion cannot first erase its recipe; dependent deletion is left to the schema's existing FK cascade.
- Added synthetic actual-route regressions to the existing API suite. See [recipe boundaries and remaining acceptance](../operations/RECIPE_TENANT_BOUNDARIES.md).

No migration, historical-data repair, hosted schema inspection, deployment or global switch to per-request RLS was performed.

Fourth-batch validation: 36 API test files / 1,073 tests passed, including 16 new recipe/deletion regressions. Documentation/register checks, import/boundary checks and `git diff --check` passed. Tests used mocks; real database and deployed acceptance remain pending.

## Fifth batch — menu references, inventory reads and zero values

Audit reference: CRIT-04, additional confirmed application-boundary gaps; not a global RLS fix.

- Menu-slot writes now validate unique dish UUIDs and verify every referenced dish within the current business before any menu mutation. Ownership failures fail closed; slot updates also retain the parent week filter.
- Shopping-list recipe reads now scope both joined dishes and ingredients to the authenticated business, preventing foreign recipe details from being returned through unchecked historical menu references.
- Menu, slot, ingredient, inventory, recipe and stock lookup failures now return errors rather than false empty-menu or zero-stock results. Failed save lookups cannot trigger creation as if the existing record were absent.
- Explicit zero portions are preserved by the menu API, editor and shopping calculation. Explicit zero reorder thresholds are preserved by the inventory dashboard. Fractional/negative portion counts and duplicate/malformed dish references are rejected.
- Added the dedicated actual-route mocked `menuInventory.unit.test.js` suite to the explicit API unit command. No database migration or hosted operation was performed. See [tenant-boundary limits](../operations/RECIPE_TENANT_BOUNDARIES.md).

Fifth-batch validation: 37 API files / 1,098 tests passed, including 25 new menu/inventory cases. Workspace application TypeScript, documentation/register, source import/boundary and whitespace checks passed. Real PostgREST joins, browser behavior and concurrent menu writes were not verified.

## Continued comprehensive pass — owner policies, branding and integration boundaries

The owner asked to address all findings and subsequently authorized public policy drafting, supplied SURVE COMPANY / Shivaji Nagar, Pune / HospitalityOS, selected Telegram instead of WhatsApp, and delegated open-source PMS and affordable-printer selection.

Implemented:

- Four substantive public policies tied to actual scope, source research and supplied operator identity; no invented registrations, guaranteed retention/deletion, bank verification or professional compliance certification.
- Generated original HospitalityOS mark via imagegen, preserved the source PNG and installed optimized transparent assets in website/admin/workspace. Updated visible branding and browser icons.
- Archived unused admin starter CSS/assets and manual/empty test helpers; moved empty root shell artifacts; renamed `isues` to `issues` with structured issue tracking; retired ignored workspace recovery data out of active source; replaced admin's product-name map with catalogue lookup. Preserved the actively used public CA certificate and intentional document redirect files.
- Shared production API destination rules and strict hosted CORS. Localhost defaults no longer carry into hosted cross-origin configuration. Retired unused startup hints; products remain selected by verified URL/entitlement.
- Rotated the guest signing secret in both active private local environments without printing it. Moved the unused nested environment and stale key export to an ignored private local retirement directory. Supabase/Razorpay/database and deployed guest secrets were not rotated.
- Added explicit scoped offline request saving and deliberate same-identity reconciliation, Telegram invoice summary review, binary receipt/PDF downloading, revocable hashed StayServe private-link rotation, standard ESC/POS KOT/bill file generation and a one-shot local TCP print tool. No message was sent, no hardware was contacted and no payment was initiated.
- Selected separately licensed QloApps, pinned the official image digest in optional isolated Compose inputs, added property-bound minimal booking lookup and UI. No PMS image was downloaded/installed and no hotel charge was posted. Financial posting explicitly remains disabled.
- Fixed real menu task generation: canonical owned dish names, published-state requirement, location-time due instants, deterministic conflict-safe IDs and preservation of existing/legacy tasks. Corrected Monday–Sunday validation. Disabled destructive menu cleanup that could erase task-credit history.
- Added nine native database harnesses and 12 defined desktop/mobile-emulated public UI cases to CI. Added interface documentation and explicit scope/acceptance limits.

The [68-ID disposition register](2026-10-16-findings.md) accounts for every supplied finding, including factual corrections and unresolved features. It does not mark missing meal-pack/session/member-portal/split-allocation/archive/PMS financial workflows complete. Suggested Supabase/Vercel integrations were not confirmed connected; no management credentials are available in the current process. Docker is present but Compose is absent. Provider configuration, actual device checks, external rotations and paid-release acceptance remain outstanding.

## Final validation for this continued pass

- Root isolated suite: **1,634 tests passed** (52 Node checks, 432 workspace tests, 1,150 API tests). This covers the existing worktree plus the added regressions; pre-existing owner/MFA/refund changes were preserved.
- The 384 MiB sequential compiler attempt encountered a heap-allocation failure; the 512 MiB rerun is recorded below. Earlier individual checks had passed.
- Production startup: 4 checks passed with synthetic configuration and no provider I/O.
- Publication guard: 5 checks and candidate-file scan passed; it does not revoke historical credentials or prove an exhaustive history audit.
- Nine disposable native PostgreSQL harnesses passed sequentially. Sandbox prevented initial database startup; the authorized rerun outside the sandbox passed. No hosted database was used.
- 12 desktop/mobile-emulated public browser cases were defined and enumerated. Browser execution and remote CI execution remain **NOT RUN**; no physical device was exercised.
- Documentation/register checks, 404-source-file import/boundary check, YAML parsing and whitespace checks passed. No full app build or deployment was run.
- The generated mark is `apps/website/public/brand/hospitalityos-original.png`; the 5.3 KiB web asset is copied to the public brand directory of all three apps. No existing user asset was overwritten.

Required follow-through: restart the local API to load the rotated private signing configuration; coordinate hosted secret rotations and compatible deployments. Complete real printer/PMS/provider acceptance and the unimplemented product workflows listed individually in the 68-finding register. No task, migration-installation status, live payment flag or production-certification claim was promoted by these local results.

Compiler follow-up: all three application type checks passed sequentially with the 512 MiB ceiling. Updated `check:demo` to use that ceiling for compiler subprocesses while retaining sequential execution and the existing lower-memory unit/source steps. Shared API destination checks and binary-download regressions were rerun successfully after extraction. The 384 MiB failure is retained above as an environment/resource result, not hidden as a pass.
