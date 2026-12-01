# Hosted beta preparation — 29 October 2026

Status: **preview deployed; API routing repaired; hosted schema reset applied; hosted login verified; business acceptance in progress**.

The user authorized rebuilding the existing hosted development database and deploying the current fixed-period MessMaster for a controlled friend test. Latest hosting direction is Vercel, with a paid upgrade before commercial trial marketing. No purchase or billing-plan change has been made. SMTP is deferred: use explicitly provisioned confirmed test identities for the controlled test; this does not certify public signup, email confirmation or password recovery.

## Vercel access restored

After reconnecting, project lookup succeeds for `mess` (`prj_IKmD2D5WGGgXkUuiKWny8DV7q9lL`) in `SURVE COMPANY`. Node 24.x and Vite are reported. Latest inspected deployment: `dpl_7WgoLhagZSF7NRCmK7ySNXfUxRKp`, `mess-nfmsymfnd-surve-company.vercel.app`, READY. Listed domains include `mess-zeta-rust.vercel.app`, `mess-surve-company.vercel.app` and `mess-git-main-surve-company.vercel.app`. Vercel SSO protection is enabled for all except custom domains. READY is build status only; current-source deployment, database rebuild and hosted business acceptance are still pending. Earlier access errors below are historical and no longer the blocker. Environment metadata inspection confirms Supabase/browser/session variables exist for production and preview; CORS_ORIGINS is production-only and FRONTEND_URL is absent from the returned list. Values were not decrypted, so correctness and credential rotation are not verified. The inspected deployment is Git-sourced and aliased to `mess-git-chore-gitlab-vercel-ready-surve-company.vercel.app`; its commit was not returned by the connector.

## Verified preparation

- Target Supabase project: `axhuylprunsmngrmknwp`. PostgreSQL 17.6 is reachable using the existing root certificate with full TLS verification. Initial default/system-trust connections failed; verification was not disabled.
- Hosted inspection found retained accounts and business records. A private logical backup is saved under `.local-db/`; `.local-db/latest-hosted-backup` identifies it. Archive catalogue validation passed: 1,573 entries, 894,259 bytes. SHA-256: `7ce80c6e27828d6384b0adc0083421309c090a21e2cdfda7db6b72066afc5da7`. Application and Auth restore rehearsal now passes in an isolated native local database; this is not a full Supabase infrastructure restore. Storage file contents and provider configuration are not included in a logical dump.
- `scripts/hosted-db-backup.mjs --project=<reference>` takes a project-matched, TLS-verified read-only backup without putting credentials on the command line.
- `scripts/prepare-hosted-schema.mjs` exports only the tested rehearsal database's public schema, retaining grants and excluding data. The private artifact and manifest are in `.local-db/hosted-preparation/`. This is a review artifact, **not ready-to-apply reset SQL**. Managed dependencies, Auth triggers, extensions, required configuration rows and restoration must be verified first. No cloud wipe has occurred.
- Vercel connection identifies team `SURVE COMPANY` (`surve-company`, `team_Wg5H9Qt7kwJGE1eXlmD5cJ0J`). Its project listing was empty. Creating `mess-workspace` returned HTTP 403: no permission to create the project. No Vercel CLI installation, local CLI authentication or `VERCEL_TOKEN` was available as a fallback. The user subsequently identified the existing project `https://vercel.com/surve-company/mess` and its GitLab auto-deployment. Use that project; do not create `mess-workspace`. Direct lookup of `mess` returned 404 with both the team slug and explicit team ID, so project visibility/settings remain unverified. GitLab SSH read access succeeds; remote `main` is `630af231c16bab4894cf0635c22b020f5aa29ca0`, while the tested working branch is `chore/gitlab-vercel-ready` at `9cd99d46ca859431749253279a1d9e028b5152c3` plus uncommitted changes. No push has occurred.

## Hosted browser runner

Copy `.env.browser.hosted.example` to `.env.browser.hosted.local`, then set the actual HTTPS origin and dedicated synthetic business/location identifiers. Keep credentials only in the ignored local file. `npm run test:hosted -- --list` lists the selected cases; `npm run test:hosted` runs them against the real hosted API.

The runner keeps the existing visible Chrome tab and uses 750 ms action pacing by default (250–3000 ms configurable). Existing readiness assertions and request-budget cooldowns remain active. No stealth settings, CAPTCHA bypass or rate-limit weakening is introduced. Vercel access protection must be satisfied through supported authentication/testing access. Hosted MFA remains interactive; no local authenticator secret is reused against a different deployment/account.

The 22-case owner/anonymous/menu/report subset excludes the local-only auto-confirmed staff signup test. A passing subset must not certify hosted signup, trial activation/expiry/extensions, staff onboarding, email delivery, backup recovery or cross-business isolation. Those hosted acceptance gates remain separate and required before public trials.

## Remaining sequence

1. Vercel project access is restored. Confirm the published commit and production branch after deployment. Configure controlled-test access; no public commercial launch on Hobby.
2. Rehearse the hosted backup restore and fresh application schema in an isolated local database. Inventory managed dependencies and prepare the exact transactional reset/rebuild. Preserve hosted Auth/Storage infrastructure; do not blindly drop managed schemas.
3. Resolve the recorded exposed-credential rotation prerequisites; configure secrets privately. Do not copy local service JWT secrets, test accounts or fake provider settings into hosting.
4. Apply the authorized hosted reset only once the backup, rebuild and recovery path are verified. Record installed schema and post-install checks.
5. Deploy compatible workspace/API and admin artifacts; verify health, redirects, CORS, permissions and test identity onboarding. Record actual URLs and source hashes.
6. Run hosted browser workflows in one visible tab, fix observed defects, and record expected/persisted business results. Complete hosted trial and staff checks, then invite the friend. Public signup/marketing remains gated on email and applicable release checks.

The local [23-case acceptance](PILOT_STOPPING_POINT_2026-10-29.md) remains valid for its recorded local scope. It does not establish this hosted deployment's readiness.

## 30 October continuation

- Rechecked Vercel project/team access successfully. Configured exact CORS origins for the confirmed production aliases and working-branch alias; configured separate production and preview FRONTEND_URL values. Existing secrets were not decrypted. Changes apply to subsequent deployments.
- Read-only hosted inventory found both Auth identities confirmed, exactly one existing platform administrator, and no non-public triggers or foreign keys pointing into public. Extensions remain outside public.
- Rehearsed the exact atomic reset SQL with `psql --single-transaction`: old business data removed, both Auth accounts retained, and only the previously designated administrator re-bootstrapped with its existing approval status and administrator flag. No other identity is promoted. The non-admin legacy identity lacks required business metadata and must complete the existing business-setup flow.
- Reset artifact SHA-256: `3d9255deca6bf189dc95d83600306059547d3596b439e86e31f98b1a8e194acf`. Local evidence remains private at `.local-db/hosted-reset-rehearsal.json`; no hosted schema changes have occurred.
- Publication guard fixed to permit only the blank hosted browser environment template, reject populated account fields, and continue rejecting private environment files. All six guard tests and the repository credential/artifact scan pass. Documentation checks and workspace production build pass (existing large-chunk warning).
- Remaining: reviewed code publication, fresh hosted backup, final managed-dependency/grant checks and authorized atomic reset, hosted runtime checks, then visible single-tab acceptance. Public trials and production readiness remain unverified.

## First hosted deployment findings

Commit `5cb48e51f9b30b14e643706de252f2112967527c` was pushed to `chore/gitlab-vercel-ready`. Vercel build logs confirm this commit in SURVE COMPANY project `mess`, deployment `dpl_FSJG8K1UvafXPKc9YYK5SfsRoG5p`, URL `https://mess-nyv98j2sf-surve-company.vercel.app`. Build is READY, frontend returns 200, but protected authenticated fetches to `/api/health`, `/api/health.js` and `/api/auth/me` return Vercel NOT_FOUND (404). This is a failed hosted acceptance gate, not a working release.

GitLab source/docs, isolated unit, startup/operator, native database, public browser and workspace build jobs all passed. These do not replace hosted API checks. GitLab also reports a Vercel status targeting a second team slug, `photosbackupsuraj56-8844`; that status must not be treated as proof for the authorized SURVE COMPANY project.

Set the authorized Vercel project root explicitly to repository root, retaining the workspace build/output settings. Corrective code removes rewrites to `.js` API destinations and uses the existing native health, index and catch-all handlers, with explicit `api/*.js` function configuration. Hosted validation remains required. Vercel connector tools disappeared after the interrupted turn resumed, and browser inventory reported its access host unavailable; reconnect requested while code-side work continued.

A fresh backup from 30 October 05:04 UTC was restored and the exact atomic reset rehearsed successfully. `scripts/apply-hosted-reset.mjs` requires matching project, fresh archive hash and successful matching reset rehearsal; it has NOT been executed remotely. Keep the cloud database unchanged until the API is working.

## Hosted reset and runtime verification — 30 October

- API discovery was blocked by `.vercelignore` directory-only exceptions: bare `api` was ignored. Explicit directory and descendant exceptions fixed function discovery while keeping secrets, backups and browser state excluded. Nested API paths now rewrite to the extensionless Express function. Current deployed code: `ed16de2`, deployment `dpl_7NFeU9c7yxcYy3UJcPqxRtRuiLr8`.
- Browser verification confirms `/api/auth/me` returns application JSON `401 SIGNIN_REQUIRED` without a bearer session. The Vercel fetch connector misleadingly categorizes this as deployment authentication failure; browser verification distinguishes it.
- The first psql migration timed out and rolled back. Rehearsed a single-request transaction plus injected-error rollback, then successfully applied at 16:21 UTC (21:51 IST). Both Auth identities retained, exactly one existing administrator restored, zero invoices, one administrator business. Backup SHA: `79a55d509f17c5359f603ca0be95c0108b900b9e68912a8096a9fca75c6fa344`. Private application evidence: `.local-db/hosted-reset-applied.json`.
- Saved test credentials successfully signed in once in the existing Chrome tab. Workspace displays approved business, no location and no activated products, as expected after reset. Hosted trial/location setup and business acceptance remain in progress.
- A failed Playwright API request emitted a temporary Vercel preview cookie in its exception. The associated share link was immediately revoked (zero remaining bypass entries), and browser helpers now suppress raw error details. A fresh scoped temporary link was obtained for testing. No application credential was printed.
- Runtime logs identified forwarded-client-IP rate-limit warnings. A Vercel-only client identity adapter is prepared with IPv6 subnet normalization; standalone requests ignore forwarded headers. Three identity tests and 28 session configuration tests pass. Limit counts/windows remain unchanged.

## Hosted acceptance checkpoint

Current preview commit `725ed1c`, deployment `dpl_4fr3zJDno7jSdKmVjUNBYysHc6JW`, is READY. The existing hosted owner signed in successfully; UI trial activation persisted after reload and PostgreSQL independently confirmed a 14-day MessMaster trial. The synthetic acceptance location was created and its selection persisted after reload.

The first 22-case hosted run stopped after **2 passed, 1 failed, 19 not run**. Team navigation encountered the expected sensitive-owner gate (403 security status, “Set up authenticator”). This is an unmet hosted MFA prerequisite, not evidence that team authorization should be removed. The runner now checks hosted MFA before traces/business actions and gives a clear setup instruction. User was asked to complete authenticator setup privately in the existing Chrome tab. No hosted factor secret is copied from local testing.

Remaining: complete hosted MFA, rerun the full selected hosted acceptance on the final deployed commit, verify trial expiry/extension and staff/onboarding boundaries separately, and publish/promote the production release only after those applicable checks. The preview is protected by Vercel; public friend access is not yet ready. SMTP and prior credential-rotation release gates remain open. Local acceptance remains unchanged.

### Authenticator enrollment rendering defect

User screenshot exposed a broken enrollment QR and an indistinct code input. Installed Supabase JS returns an SVG data URI; the screen incorrectly wrapped it in another SVG data URI. Added a shared source normalizer supporting hosted data URIs and native raw SVG, plus explicit code-field styling and a six-digit placeholder. Nineteen focused authenticator/security-gate tests pass. Enrollment secrets remain account-owned; the unfinished key shared in chat must be replaced through a new setup before verification.


### Verified owner and hosted journey checkpoint — 30 October 2026

On preview commit `01e5c71` (`dpl_F3swhekWcorLpL7VZdFzWEyXWUNT`), the user completed hosted authenticator verification. The 22-case run finished **15 passed, 1 failed, 6 not run** in 12.3 minutes, with **one tab and zero password sign-ins**. The fixed-membership financial journey passed in 5.7 minutes, covering its collection, statement, cancellation, credit/refund and renewal assertions.

The meal journey exceeded its 240-second overall deadline while reaching the first late-arrival member. Its trace showed no API 5xx response; the recorded redemption 409 was the expected unpaid denial. This is incomplete evidence, not a passing meal workflow. Hosted latency, visible pacing and the real cutoff wait exhausted the local journey budget. The hosted meal budget is now 480 seconds (local remains 240); fixture budget accommodates it, with assertion/action deadlines unchanged. Cleanup navigation also failed after the runner disconnected at timeout; subsequent setup must restore the configured location.

Owner verification expired after the run. The existing signed-in tab was returned to Team & Access for user-owned re-verification; no password login, factor reset or MFA bypass occurred. Remaining: rerun meal/location/team/menu/report/anonymous cases, record actual outcomes, then address the separate public onboarding/trial/staff and production-release gates above. No production readiness or public availability is claimed.


### Follow-up hosted failures

After the user refreshed owner verification, the meal rerun failed waiting for `Served 0` within the unchanged 20-second assertion deadline. Vercel logs subsequently confirmed POST `/api/mess/sessions` returned 200 in 2307 ms, but its server arrival occurred roughly 24 seconds after the browser trace recorded request initiation. A later read-only PostgreSQL check found zero blocked sessions; this does not exclude earlier transient blocking. Added an explicit successful POST-response check (60-second network bound) before asserting rendered session content. The next rerun instead failed waiting 20 seconds for the member-contract POST response. The broader delayed-request cause is still unresolved; increasing the overall test deadline alone did not fix it.

An independent location journey also failed waiting for the Edit button after location selection. The location trace and JSON results are retained privately in `.local-db/hosted-location-failure/`; no login/session artifacts are published. These failures are not certified as business-logic regressions or infrastructure-only issues without further evidence. Meal and location journeys remain release blockers. Remaining independent cases are being checked separately so their evidence is not hidden by the fail-fast setting.

Validation of runner-only adjustments: documentation/register checks pass; browser session/request-budget/TOTP helper tests pass; repository scan passes (938 candidate files, six scanner tests). No application or schema change was made in this follow-up, and no additional deployment was needed.


### Protected-preview anonymous testing correction

The anonymous guard case reached Vercel login because its cookie clearing removed preview access. The helper now retains only a secure `_vercel_jwt` cookie scoped to the exact tested `*.vercel.app` hostname; application cookies and local/session storage are still removed, and authorization-header leak checks remain. Two boundary tests cover exclusion of application cookies, parent/other domains, insecure cookies and non-preview origins. Owner storage restoration now occurs on an intercepted empty same-origin document before app boot, avoiding concurrent login initialization. These are test-harness changes, not application authorization bypasses.

One failed restoration caused a subsequent run to perform one password sign-in from the existing private environment; the earlier zero-login evidence must not be generalized to this attempt. That run correctly stopped at expired MFA. MFA preflight is now limited to the team screen and sensitive owner journeys; reports/menu/anonymous checks can proceed without extending owner verification. Their live rerun remains pending; sensitive actions still require a fresh user code.


### Latest evidence and session-preservation fix

The protected-preview anonymous guard case now passes (1.9 minutes). Reports failed both while changing to the seven-day period and, on a follow-up, waiting for the initial analytics response within 20 seconds. No passing report claim is made. Navigation is now bounded to 30 seconds; shared screen navigation waits for DOM readiness, with content assertions still required.

Repeated single password sign-ins in follow-ups were traced to `prepareOwnerPage`: a 12-second account-context timeout unconditionally triggered credential entry. It now allows 45 seconds and signs in only if the app actually navigated to `/login`; an unverified existing workspace session fails without replacing it. Regression coverage confirms this behavior and genuine expired-session recovery. The complete helper suite passes **20 tests**. App authentication, MFA duration and server rate limits are unchanged.

Aggregate coverage is currently **16 distinct selected cases with passing evidence**, with meal/location/reports unresolved and team/menu pending. This is evidence across runs, not a clean 22/22 result. Hosted performance/reliability remains a blocker, alongside the separate public-launch gates. Continue from the existing Chrome tab; do not reset the database, replay uncertain payments, or broadly disable protection to obtain a green result.


### End of follow-up browser runs

The menu-only run confirms **one tab, zero password sign-ins** after the session-helper fix. It failed navigating to `/mess/dishes` at the new 30-second navigation deadline, before menu assertions. This is a page-load failure in addition to the earlier API-response delays, and concurrent browser inspection was not used in this run. Final aggregate for these follow-ups: **16 distinct cases with passing evidence, four unresolved workflows (meals, location lifecycle, reports, menu), two team cases pending renewed owner verification**. There is no clean 22-case hosted pass. The original full-run and targeted logs remain private under `.local-db/hosted-*.log`.

The bounded hosted stopping point has not been reached. Next work: diagnose delayed browser requests/page loads, rerun the four affected journeys without weakening business assertions, verify the two owner-only team cases, and then obtain a clean selected acceptance run. Public onboarding/trial-expiry/extension, invited-recipient activation, SMTP/provider readiness, credential rotation and production promotion remain separate launch gates. Do not market this preview as production-ready based on the local pilot result.


### Report diagnostic passed

After the failed runs, an authenticated-tab `/api/health` request returned 200 in 686 ms. Added optional `E2E_TRACE=0` for diagnosis (default tracing remains enabled). With trace recording disabled and every business assertion and deadline unchanged, the report case passed in 35.3 seconds (46.1-second run), one tab, zero password sign-ins. This verifies displayed member counts, seven-day rows, injected read failure and recovery. It does **not** establish tracing as the sole cause of earlier stalls; compare/retest before concluding that.

Updated aggregate: **17 distinct passing cases; meals, location and menu unresolved; two team cases pending recent owner verification**. The existing tab is returned to Team & Access for user verification. This remains a cross-run checkpoint, not a full-suite pass or production approval.


### 31 October — longer owner verification deployed and team checks passed

User requested fewer authenticator interruptions. Commit `c8d9405` deployed READY as `dpl_BF9jSW7k9iJR93Lrg6BEd6vY1WpN`. Authenticated `/api/team/security-status` returned 200 with an exact 60-minute window. Server-only `PRIVILEGED_MFA_MINUTES` supports integer 15–60, default 60; malformed values reject startup. This shared owner/admin policy still requires verified factors, signed actor-bound AAL2 evidence and fixed expiry from MFA time, not a sliding window. Server/security tests: 39 passed; owner UI tests: 40 passed; workspace build passed.

Two hosted team cases passed in 1.4 minutes, one tab, zero password sign-ins: invitation persistence/revocation and mismatched confirmed identity denial. Aggregate is now **19 distinct passing cases across runs**, not a clean final suite. A meal rerun failed at the missing newly-created plan option. The member screen currently treats missing/loading plan data as an empty list; a targeted loading/error guard and six focused regression tests are prepared, with hosted retest still required. Location and menu reruns are in progress. No database reset or production promotion occurred.


### Latest preview retest — 31 October

Member read-state fix `6a5ccfa` deployed READY as `dpl_9JpefgdmmbSZ4c98LJRHaDpNFVpL`. Six member-screen regressions and the workspace build pass. The hosted meal journey progressed through the earlier missing-plan point, eligibility, unpaid denial, participation, duplicate redemption and cutoff, then failed waiting 20 seconds for the late-arrival success message. Runtime logs later show the corresponding redemption returned HTTP 200 (5279 ms server processing). This does not certify the UI result or complete the meal case: delayed delivery/confirmation remains unresolved. One tab, zero password sign-ins; no further authenticator prompt was needed. Location/menu are being retested independently. Aggregate remains 19 distinct passing cases across runs.


### Location pass and remaining two workflows

On `6a5ccfa`, location creation/pause/resume/closure/archive passed in 48.4 seconds. The following menu case saved its slot but failed on full-load reload. Changed menu reloads to DOM-ready navigation, retaining persisted-content and published-lock assertions. The next menu run saved and published successfully, then failed waiting for the Monday slot after reload (20-second content deadline). Menu persistence/locking is therefore still incomplete, not passed. Both runs retained one tab with zero password sign-ins.

Current bounded selected acceptance: **20/22 distinct cases have passing evidence across runs; meal late-arrival confirmation and menu reload/locking remain unresolved.** These are not new-feature tasks. Complete their diagnosis and then obtain a clean final selected run before claiming the hosted testing stopping point. The 60-minute sensitive verification window is deployed and confirmed; no MFA bypass or additional password login was used in these runs.
