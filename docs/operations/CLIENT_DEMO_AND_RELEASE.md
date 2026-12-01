# Fixed-period MessMaster pilot and client demonstrations

Current local verification: see the [29 October stopping-point report](../testing/PILOT_STOPPING_POINT_2026-10-29.md). The dated source-only observations below are historical; hosted paid-release gates remain separate.

Scope approved by Suraj on 7 October 2026: **fixed-period MessMaster pilot; DineMaster and StayServe are previews**. Approved public enquiry address: **survecompany9011@gmail.com**. This does not approve prices, support commitments, legal terms, production deployment, live charges or SRS completion. The full M1/D1/S1 requirements remain in the [SRS](../requirements/HOSPITALITYOS_SRS.md).

## Start and check

From the repository root:

```sh
npm run check:demo
npm run dev
```

The first command runs source-boundary/documentation checks, isolated unit tests and three app typechecks **sequentially** with a 384 MB Node heap ceiling. It does not launch a browser, build production bundles, send email, call payment providers or connect to Supabase. Passing is not a paid-release certificate. Run checks before starting the four development services to reduce laptop load.

The second command starts the website at http://localhost:3000, customer workspace at http://localhost:5173, owner-only platform administration at http://localhost:5175 and API at http://localhost:3001. It refuses occupied ports. If already running, stop the previous development command with Ctrl+C first. Never kill unrelated processes to free a port. See [first-account setup](RUN_AND_FIRST_ACCOUNT.md).

There is **no default login**. Use your own verified Supabase account. A customer organization owner is not automatically a platform administrator. The platform operator approves businesses through the admin panel; product activation is a separate explicit action.

## Prepare a demonstration safely

### Start with the public sample walkthrough

After `npm run dev`, open **http://localhost:3000/demo**. This is a newly implemented, read-only presentation that needs no account and makes no business API requests. All records are explicitly synthetic; there is no demo login, shared password, Supabase seed, payment or state persistence. It is distinct from the actual authenticated application, not a substitute for live workflow acceptance.

Choose MessMaster, DineMaster or StayServe. Each has four chapters with previous/next, direct chapter selection and restart. Switching products resets that story to its first chapter. For MessMaster, show ₹3,000 billed → ₹1,000 collected/₹2,000 due → fully funded current period → a separately unpaid renewal. Restaurant and hotel stories are visibly labelled previews and never simulate successful payment or checkout.

For the quick client presentation: show the homepage, select **Explore the sample demo**, walk through MessMaster, briefly compare the other two previews, then open **Discuss my business** for the approved email contact. Use **Open the real workspace** only when you are ready to demonstrate an isolated, approved synthetic organization with your own verified identity.

### Manually check the new UI on your device

1. Visit `/` and `/demo` on desktop and a narrow/mobile viewport. Confirm text, tabs, totals and chapter controls fit without horizontal page scrolling.
2. Switch all three products, click through all chapters and use Start again. Confirm the sample label stays visible and no real record is created.
3. Use Tab, arrow keys, Home and End on the product tabs; confirm visible focus, correct selection and that Next/Previous follow the chosen story. At the last chapter the forward action opens Contact.
4. In the real `/platform`, check the setup panel against actual approval/location/access state. Pending organizations must not see an operational Open button. Expand Subscription options/history only when discussing billing.
5. If a history request fails, verify an explicit history error rather than an empty ledger, while verified product links remain available. If checkout status fails, checkout actions must disappear. If product access fails, use Retry workspace; no cached activation or trial buttons should remain visible.

Browser, touch, responsive layout and visual acceptance remain manual. Node-rendered tests do not establish pixel-perfect layout or actual keyboard/device behavior. No automated browser/cursor control has been used.

### Then prepare the actual application

1. Use an isolated demo organization or staging project with synthetic records. Do not show an existing client organization, staff directory, billing key, environment file or platform-admin client list to prospects. Do not run legacy seeds or reset the shared database.
2. Register a distinct owner account using an inbox you control; verify email. Approve that organization from the authorized platform-admin account. Do not give clients the platform-admin login.
3. Create a clearly named synthetic location such as `DEMO ONLY — Hostel A`, then explicitly start the MessMaster trial. Trials are one-time and are not reset for each presentation. If already expired, resolve demo access through the agreed operator process; do not fabricate payment or modify expiry directly.
4. Select this location and create a fixed-period plan with a ₹3,000 fee and agreed meals. Prepare synthetic members named `DEMO ONLY — Member A` and `DEMO ONLY — Member B`, not real customer details. Choose valid service dates in the UI. Original contract terms freeze when purchased.
5. Check internet/API availability and open the needed screens yourself. Keep credentials, recovery links, guest capability links and financial audit details out of shared recordings. No automated browser control is part of this process.

## Fifteen-minute client walkthrough

| Segment | Show | Expected explanation |
| --- | --- | --- |
| 2 minutes | Website → three product cards | Different buyers/workflows; only fixed-period MessMaster is the first pilot scope. Restaurant and StayServe are previews, AR is deferred. |
| 2 minutes | Sign in → approval → location → Mess workspace | Real Supabase identity, no shared demo password; organization approval is not payment or automatic product activation. Prepare approval before the live presentation. |
| 3 minutes | Member A fixed contract → Dues | Frozen ₹3,000 bill and selected dates/meals. An unpaid member has no funded service unless named manager credit was explicitly approved. |
| 3 minutes | Record ₹1,000, refresh; then ₹2,000 | Remaining due moves ₹2,000 → ₹0, not double-counted cash. Manual collection is operator-entered evidence, not bank-verified payment. Refresh and view the receipt. |
| 2 minutes | Today's attendance and later renewal | Eligibility uses the applicable funded contract. Renewal retains member identity and creates separate terms and a separate bill; overlapping purchased periods are refused. Attendance is not a complete reservation/cutoff/redemption engine. |
| 2 minutes | Dues/reporting, optional synthetic Member B cancellation | Bills, collected cash, fee credits and money owed back are different. Credits require effective cancellation and are irreversible in this version; do not issue them on real records just for a demo. |
| 1 minute | Known limitations and next discussion | Agree buyer fit, supported workflow, capacity, onboarding, support and commercial terms. Do not promise missing features or automatic refunds. |

For a controlled credit example, use a separate **synthetic** fixed contract with no attendance on/after its cancellation date. Collect ₹1,000 against ₹3,000; cancel effective today; credit ₹2,500 with a reason. The result is ₹500 net fee, ₹0 due and ₹500 owed back—not a refund. This operation cannot be undone in the current UI. Follow [credit acceptance](MEMBER_ADJUSTMENTS.md) before demonstrating it.

## Honest sales boundary

- In scope for demonstration: fixed-period contracts, sequential renewals, date-specific eligibility, manual receipts/dues, service cancellation and bounded owner fee credits, plus current branch/team and business approval screens.
- Not included: meal packs, reservation/cutoff/no-show automation, automatic refunds, receipt/credit reversals, guaranteed complete financial statements, outbound WhatsApp campaigns, offline operation, advanced payroll, automatic stock costing, PMS connectors or AR.
- Restaurant/room-service preview access remains separately activated. New checkout creation for either preview is denied by the API, including direct requests. Existing subscriptions, provider webhooks and cancellation remain intact; this change does **not** automatically cancel old provider subscriptions.
- MessMaster test checkout is allowed only with configured test keys. The UI labels it as test checkout. Synthetic catalogue prices are not a published final tariff. Do not collect real merchant meal money through the platform's SaaS account.
- Live MessMaster checkout is disabled by default. `MESS_PILOT_LIVE_CHECKOUT_ENABLED=true` is a **server-only operator switch**, not an acceptance certificate. Leave it unset/false until all relevant gates below are signed off and the approved commercial catalogue matches configured provider plans. Never enable it merely to get a green test.
- `GET /api/saas-billing/checkout-status` requires authentication and returns non-secret per-product availability; `POST /api/saas-billing/subscriptions` returns `409 CHECKOUT_RELEASE_BLOCKED` before claiming or contacting the provider when release policy forbids checkout. Existing authorization still applies.

## Required before the first paying client

These gates remain **open** unless actual evidence is recorded. Scope approval is not blanket approval to waive foundation security or financial integrity.

| Gate | Remaining work/evidence | Responsible reviewer |
| --- | --- | --- |
| Pilot terms | Exact fixed-period scope, capacity, prices/taxes, renewal/expiry closeout, support hours and written exclusions; qualified legal/privacy/retention/refund review | Suraj + qualified advisers |
| Identity and isolation | Complete route/RLS/realtime denial audit for exposed pilot routes; privileged MFA/re-authentication and revocation acceptance | Engineering + operator |
| Financial correction | Safe audited receipt/credit reversal and returned-money handling, or an explicitly approved safe operating restriction; reconcile all existing liabilities | Engineering + operator/accounting reviewer |
| Subscription acceptance | Test authorization vs captured activation; signed/duplicate/out-of-order webhook, cancellation, suspension and expiry closeout; approve prices before live plan setup | Operator + engineering |
| Production environment | Choose domains/hosting, deploy website/workspace/admin/API, configure exact auth redirects/SMTP/CORS/HTTPS, verify secrets and artifact contents | Suraj + deployment operator |
| Operational recovery | Demonstrate backup restore in isolation, monitoring, incident contact and forward recovery procedure; measured capacity without laptop load testing | Deployment operator |
| Human workflow acceptance | Manually run registration/recovery/invitation, branch switching, funded/unfunded attendance, receipts, renewal and failure recovery on supported devices | Suraj + pilot operator |
| Build and handoff | Production builds on an agreed machine, versioned release evidence and signed known-limitations handoff; no unresolved critical defects | Engineering + Suraj |

The existing root Vercel configuration covers the workspace/API entry point only. It does not deploy all four applications. `npm run dev` is development, not hosting. Production bundles, remote staging deployment and the full acceptance matrix have not been verified by the new source-check command.

## Acceptance record template

### Engineering evidence — 7 October 2026

Environment: local working tree, reviewed by Codex; no deployment or new migration in this release-boundary pass. `npm run check:demo` passed, followed by the expanded website suite and website typecheck after the final origin-validation change. Total isolated tests: **534** (35 root Node checks, 94 workspace tests, 405 API tests). All three frontend typechecks passed. Structure checks covered 262 source files; documentation checks covered 23 active documents and 170 SRS IDs. TypeDoc regenerated successfully; tracked diff whitespace checks passed.

Test fixtures were synthetic/in-memory. No shared database records, provider resources or accounts were changed. No browser, live payment, full production build, deployment or backup restore was performed. These results are source-level evidence only; all applicable manual/production gates above remain open.

### Record each manual or production check

Demo-UX handoff, 8 October 2026: the homepage and `/demo` now provide a shared-theme presentation with three four-chapter stories; the real workspace has setup guidance, independent scoped loading/error states and expandable billing controls. The full source-check pass succeeded with **550 tests** (42 root Node, 103 workspace, 405 API), all three frontend typechecks, 268 source-file boundary checks and documentation validation. All 12 sample chapters were rendered in Node tests. No database, provider or browser automation was used. Visual layout, touch and real keyboard focus still require the manual rehearsal above; code checks do not establish those results.

For each gate record: release identifier/commit, migration version, environment and URL (no secrets), tester, time, synthetic fixture scope, expected result, actual result, PASS/FAIL/NOT RUN, private evidence reference and unresolved defects. Repeat relevant acceptance after a release/configuration change. Never replace NOT RUN with PASS based on code inspection.

Before a prospect demo, manually confirm all visible pages, email enquiry link, mobile navigation and chosen workflow work on your device. If an API is unavailable, show the error honestly and stop that workflow; do not replace it with fake success.

Public contact update, 18 October 2026: Suraj replaced the earlier enquiry address with **survecompany@gmail.com**. Use this address in current public pages, deployment settings and acceptance checks.
