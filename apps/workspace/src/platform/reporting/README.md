# Dashboard response validation

The mess dashboard consumes `/api/analytics/dashboard` with the `7d` timeline. Its attendance array is `timelineTrend`, not the obsolete `weekTrend` field. Required metrics, arrays and calendar dates are checked before data enters the rendering path. Missing or malformed fields produce a query error and a visible Retry state, never invented zero metrics. Extra analytics fields are ignored by this dashboard-only parser; the full Analytics screen is unchanged.

`DashboardPage.unit.test.tsx` renders schema-shaped empty/populated responses in Node memory and checks invalid-response rejection, loading/error states and cancellation. No browser automation or live database writes are involved. Run `npm run test:unit --workspace @hospitalityos/workspace`.
