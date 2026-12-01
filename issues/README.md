# Repository issue register

Maintained by Codex, 16 October 2026. Audit-wide dispositions are in [the remediation register](../docs/audits/2026-10-16-findings.md); each open entry records its remaining dependency. Add new reproducible issues as Markdown files with expected/actual behavior, environment, severity, affected requirement, evidence and acceptance checks. Never include credentials or customer data.

## LOC-001 — Business inactivity appears to delete a location

- **Original report:** [retained text](issues.txt), with original local screenshot retained in this directory. Do not publish unreviewed screenshots as acceptance evidence.
- **Expected:** temporary suspension preserves the location and its history and can be resumed under an approved operating policy.
- **Current protection:** current API blocks permanent deletion, direct lifecycle changes and premature archival. The UI now distinguishes inactive existing locations from a business with no locations.
- **Status:** RESOLVED (25 October 2026).
  - Temporary pause and resumption via `is_active` toggle is enabled for business owners without altering tenant scope or archived locations.
  - Context queries (`get_my_profile_context`, `messesApi.list`, bootstrap) load all organization locations (active and paused) so paused locations never disappear from view.
  - Permanent deletion is supported for locations with zero obligations (0 subscribers, invoices, orders, workers, rooms), with automated safety guards preventing deletion if historical commitments exist.
- **Acceptance:** verified via unit test suites (`npm run test:unit`, `npx vitest run apps/api/src/tests/locations.unit.test.js`) and database migration 041 applied to Supabase.
