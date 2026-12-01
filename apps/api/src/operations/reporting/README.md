# Operational reports

Codex, 8 October 2026. The legacy `global.routes.js` now scopes every source query, including invoice/payment joins, to current role-eligible locations. Source failures return errors rather than fabricated zero metrics. Other reporting paths retain their own guards and need full review.

See the [authority matrix and limits](../../../../../docs/operations/OPERATING_AUTHORITY.md). This API slice does not certify legacy pagination, float arithmetic, time boundaries, complete purchased-period eligibility or cross-product metric definitions. Mocked route tests are included in the API unit command; no remote data is part of those checks.
