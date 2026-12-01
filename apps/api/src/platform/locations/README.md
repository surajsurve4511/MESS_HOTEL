# Locations and closure discovery

Owners configure their own active/pending businesses. Staff lists/detail reads use explicit organization-scoped location grants. Owner-only closing is an audited, replay-safe transaction backed by serialized database commitment guards. Direct lifecycle edits, silent transfers, permanent deletion and archival shortcuts remain blocked.

The owner-only checklist is a validated, point-in-time read; it never authorizes archival or resolves balances. The canonical versioned route is `/api/v1/locations/:id/closure-checklist`, with the guarded legacy alias preserved. See [OpenAPI](../../../../../docs/api/foundation.openapi.json) and [scope/acceptance](../../../../../docs/operations/TRANSACTIONAL_ONBOARDING.md).

See [closing scope and manual checks](../../../../../docs/operations/LOCATION_CLOSING.md). Closing does not complete contract/refund/transfer or archival requirements. Missing migration/partial responses fail safely; never substitute a plain `is_active` update.
