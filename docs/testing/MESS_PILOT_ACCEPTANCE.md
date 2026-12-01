# Fixed-period MessMaster pilot acceptance

Scope approved by the user: existing fixed-period MessMaster for demonstrations and a controlled pilot. Preview-product breadth, new features and harmless lint cleanup do not extend this phase. Hosted paid release is a separate gate.

## Current decision

**Complete for the agreed local pilot testing phase.** GO for demonstrations and an operator-supervised local fixed-period pilot; hosted paid production remains NO-GO. See the [final report](PILOT_STOPPING_POINT_2026-10-29.md) for exact scope, source, limitations and release work.

Final run: **23/23 passed in 6.9 minutes, one tab, zero password sign-ins**. [Evidence](evidence/pilot-23-passed-2026-10-29.json). Staff acceptance/revocation, menus and reports passed in this aggregate alongside owner money/meal/location journeys.

## Bounded evidence map

| Workflow | Current executable evidence | Remaining gate |
| --- | --- | --- |
| Owner login/session and MFA | Browser session/TOTP tests; same-tab owner journeys; anonymous route guards; MFA verified before sensitive actions | Passed in the 20-case run |
| Business/location access | Browser create/select/reload/pause/resume/close/archive; fixed-pilot SQL tenant and obligation checks | Passed: assigned location only, cross-location denial and retained-session revocation |
| Members, plans, contracts and renewals | Real browser immutable terms/purchase/renewal; SQL overlap, replay, per-period funding and concurrency | Passed in the 20-case run |
| Collections and statements | Browser exact partial/full payments, reference validation, overpayment denial, committed-response loss/retry and statement | Passed in the 20-case run |
| Cancellation, credits and refunds | Browser rejection/withdrawal/failure/return; 25 refund DB checks; SQL immutable history and races | Passed in the 20-case run |
| Meals | Browser unpaid denial, credit eligibility, skip/attend, duplicate/late/capacity rules and closing; SQL cancellation/redemption and staff-revocation races | Passed in the 20-case run |
| Team | Owner invitation/revocation UI; different confirmed-email rejection via real browser fetch; SQL/API identity and role checks | Passed: intended recipient, role replacement, cross-location/team denial and revocation |
| Weekly menus, dishes and reports | Screen checks; existing source/API tests | Passed: dish/menu persistence and publication lock; real report values, failure/retry and dues link. Export limitations in final report. |
| Build and correctness checks | Latest workspace 456 units and build passed; API 1,169 passed; fixed-pilot SQL rerun passed | Final workspace build/456 units and browser types passed; prior unchanged API/SQL evidence retained |
| Lint risk review | 308 errors/10 warnings; error inventory saved | Reviewed: 308 errors/10 warnings remain as documented debt; stale camera closure fixed |

## Commands and reporting

`npm run test:pilot` selects the bounded owner/browser subset using the existing persistent Chrome profile, real backend, same-tab checks and rate-aware waits. `npm run test:pilot -- --list` displays selection. Selection itself does not certify staff or other missing journeys.

Use `npm run test:fixed-pilot-db` and `npm run test:member-refunds-db` for isolated native PostgreSQL transaction/permission evidence. SQL evidence complements browser acceptance; it does not prove a staff user can complete the UI journey.

Final report must identify tested source/environment, supported scope, explicit exclusions, limitations and separate demo/controlled-pilot decisions. Stop this phase only after its agreed gates are satisfied or a concrete blocker and no-go decision are documented. Never translate a passing owner subset into paid-production certification.
