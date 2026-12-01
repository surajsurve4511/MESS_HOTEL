# HospitalityOS platform-admin app

The platform-owner console uses the shared orange/navy theme and the same Supabase identities as the client workspace, with its own session storage key. It is not a customer dashboard or a second authentication system.

Run the whole monorepo from its root with `npm run dev`; the admin app is at `http://localhost:5175`. Only an explicitly authorized confirmed platform operator can enter; there are no default/shared credentials. The server independently checks current authority and recent MFA on every admin request.

Implemented: TOTP enrollment/verification gate, whole-dataset business search/status counts including legacy pending/rejected applications, bounded stable pagination, reasoned approve/reject/suspend/restore review, immutable recent access history and truthful billing configuration. State changes use scoped idempotency and cannot create payment or extend product periods. Active customers cannot be rejected as applications. QR/setup secrets are ephemeral; do not copy them to screenshots/chat.

Read [privileged policy/operator checks](../../docs/operations/PRIVILEGED_ADMIN_ACCESS.md), [admin OpenAPI](../../docs/api/admin.openapi.json), [execution record](../../docs/implementation/PROGRESS.md) and [remaining tasks](../../docs/implementation/TASKS.md). Owner MFA, appeal/support workflows, genuine financial/operational health and manual acceptance remain open; this app is not full production certification.

Use the root `npm run check:demo` for bounded source/unit/type checks. No browser automation is needed or authorized. A production build is separate and resource-intensive; agree timing before running it on this laptop.

The root Vercel deployment builds this console under `/admin` alongside the customer workspace. Its API uses the same origin. The existing confirmed operator signs in with the same Supabase account and completes recent MFA before client-directory access. The console retains its separate `messmaster-admin-auth` browser storage key.
