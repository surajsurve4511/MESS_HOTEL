# Fixed-period MessMaster stopping-point report — 29 October 2026

**Stopping point reached. GO for demonstrations and an operator-supervised local fixed-period MessMaster pilot within the scope below. NO-GO for hosted paid production until the separate release gates are completed.**

Final aggregate: **23/23 passed in 6.9 minutes; one Chrome tab, zero password sign-ins, owner session restored and browser kept open.** [Sanitized browser evidence](evidence/pilot-23-passed-2026-10-29.json). No skipped or flaky cases in the final run.

## Scope and environment

The agreed finish line is the existing fixed-period MessMaster demonstration/controlled-pilot scope. It is not all-product or paid-production certification. Testing uses visible local Chrome, one persistent tab, real native PostgreSQL, Supabase-compatible local Auth/PostgREST and the real API. The original development database remains preserved; synthetic records live in the migrated rehearsal database. Staff signup uses local automatic email confirmation; it does not verify email delivery.

Source is the uncommitted working tree based on `9cd99d46ca859431749253279a1d9e028b5152c3`. The [source manifest](evidence/pilot-source-2026-10-29.json) records file hashes; this is not a committed release artifact. No deployment, checkout enablement or new product feature is included.

## Evidence and expected business results

| Area | Recorded acceptance |
| --- | --- |
| Owner and access boundaries | Persistent owner identity, recent MFA for sensitive changes, anonymous private-route denial, selected location survives reload. |
| Membership and money | Plan/contract creation, immutable terms, partial/full collection, electronic reference required, overpayment rejected, lost committed response safely retried, cancellation/fee credit, refund rejection/withdrawal/failure/reconciliation/return and renewal. Statement amounts reconcile with these operations. |
| Meals | Unpaid access denied; approved credit permits service; skip/attend, duplicate redemption denial, frozen preparation count, late reason/capacity and session closing. No meal action changes fixed fees or validity. |
| Location lifecycle | Create/select/reload, pause/resume, explicit closing, obligations and empty-site archive persist. Native SQL covers outstanding obligations and concurrent access changes. |
| Staff | Owner creates/revokes private invitation; wrong confirmed identity rejected. Intended recipient signs up and accepts; only assigned location is listed, another location and owner team directory are denied. Owner replaces role with chef and reload verifies it. Explicit closeout revocation removes the location; the retained staff session receives 403 for its former menu and sees no operational location. Owner session restored without logout. |
| Dishes and weekly menus | New dish, selection by ID, portions and notes survive reload; published state locks editing; unpublish permits a persisted correction. Deletion stays disabled to retain history. |
| Reports | Rendered member counts and each attendance row match real backend values; changing the period requests the selected range. Network failure hides report results; retry restores real data. Link reaches dues/collections. This report has no export control; individual statements are covered by the financial journey. |

The real-browser checks complement the earlier passing fixed-pilot SQL suite (permissions, transactions, retries, concurrency, rollback), 25 refund database checks, 1,169 API unit tests and nine-suite native database aggregate. They do not establish every possible timing/device combination. Earlier 45-case broad browser evidence remains historical preview-product evidence; no claim is made that the expanded all-product set was rerun in this phase.

## Fixes in the final acceptance pass

- Menu editor sent dish objects to an API requiring IDs, and attempted to render names from stored IDs. Corrected both directions and verified with persisted real browser writes.
- Menu load failures now offer retry rather than displaying an apparently empty schedule; publishing is disabled while the menu is unverified.
- Menu timing controls now explicitly identify a page-only preview. The former saved/scheduling claims were false; actual attendance windows remain configured in Attendance.
- Reports now direct users to implemented statements/credits and attendance cutoffs instead of saying those features are unimplemented.
- Removed a stale camera callback closure found during lint review so capture uses the current stream and upload callback. Real camera/provider acceptance remains separate.

## Runner corrections

The first final aggregate attempt passed 22 cases but expired owner MFA during staff form entry after a rate-limit cooldown. The app correctly removed sensitive access. The runner now checks remaining server-reported MFA validity and, when fewer than four minutes remain, waits for expiry and verifies a fresh code through the normal UI. A subsequent attempt reached successful role replacement but failed because its status locator matched both loading and success messages; the assertion now targets the role-assignment message. Neither correction weakens application authentication or changes business logic. Another aggregate attempt stopped at an invalid-email assertion after the input changed; the test now fills email last and asserts the actual value and validity before submission. The complete passing aggregate supersedes these failed attempts; no login-validation bypass was introduced.

## Checks and debt

Workspace production build passed; 456 workspace units passed; browser TypeScript and three session/TOTP/request-budget test files passed. Repository credential/artifact check passed. Documentation, implementation-register, repository and source-structure checks passed. Browser TypeScript passed after the MFA fix; the last selector/input-order changes were exercised by the final browser run.

[Workspace lint evidence](evidence/pilot-final-lint-2026-10-29.json) remains nonzero: **308 errors and 10 warnings**. The errors are 304 explicit `any` types and four mixed-export fast-refresh findings. These reduce static guarantees or affect development refresh; they are not proof of functional correctness or demonstrated pilot failures. The ten hook warnings are in restaurant/customer preview code (derived dependency stability, fetch lifecycle and generation cleanup), outside the fixed-period pilot. The dish camera stale-closure warning was addressed. No lint rule was disabled. Keep this debt visible; a repository-wide zero-lint requirement was not the agreed exit criterion. Production build also reports large chunks.

## Release limitations and next bounded phase

A hosted paid launch still needs a separately versioned staging deployment, migrations/configuration verification, email confirmation/reset/invitation links, Auth redirects/CORS, backup/restore and rollback rehearsal, monitoring and operator ownership, and applicable external credential/release-register checks. Verify payment-provider checkout/webhooks if selling subscriptions through that integration. Storage/Realtime are not provisioned locally; image upload, live feeds and promised external notifications are not certified here. Do not promise those in the pilot.

Restaurant and room service remain previews. Meal packs, member self-service, preparation/waste comparison and net-profit reporting are outside this fixed-period scope. Preview timing changes do not persist or control attendance. The controlled pilot is operator-supervised in the verified local setup; taking real customer data into a hosted service requires the release checks above. Existing parent-package statuses and `production_certified: false` remain unchanged.

Continue with the established method when opening that next phase: preserve one Chrome tab/profile and owner session, use dedicated real-backend test records, verify visible content and persistence plus negative/retry cases, fix observed defects, retain MFA and authorization constraints, and record environment/source evidence. Do not turn navigation-only smoke checks into business acceptance or repeatedly sign out to rerun tests.
