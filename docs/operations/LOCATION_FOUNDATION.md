# Location foundation implementation and manual checks

Prepared by Codex, 2 October 2026. This is a partial delivery against PLT-01 through PLT-05 and PLT-09, not completion of the full foundation release.

## Delivered

- New owner provisioning no longer invents example messes/outlets. Existing records are retained.
- Pending owners may create/configure real locations; this does not approve the organization or activate a product. Staff and suspended accounts cannot use pending-owner setup.
- Server location lists/detail reads distinguish owning accounts from explicit organization-scoped staff grants. Configuration is owner-only and validated; browser-supplied organization IDs cannot set ownership.
- Only business/location identifier preferences are persisted. Old persisted objects are discarded. Login and list refresh reconcile selection against fresh, active server records. Empty lists clear selection.
- Operational screens display setup/loading/error states instead of using an unavailable location. Individual mess screens no longer independently fall back to the first list entry. Business, identity and location changes replace the query cache and cancel old query work.
- Normal location deletion returns `409 LOCATION_DELETION_DISABLED`; it never performs dependent deletes. Changing operating status through ordinary edits returns `409 LOCATION_LIFECYCLE_REQUIRED`. The UI disables both actions until safe lifecycle work is delivered.
- Failed account/context reads return an explicit unavailable response instead of fabricated organizations, false empty data or additional owner provisioning.

## Manual checks on your device

Restart from the root using `npm run dev`. No automated browser/cursor testing is used.

1. Sign in to an approved account with zero accessible active locations. Open `/dashboard` and `/attendance`: expect **No location selected**, no operational form and an owner-only setup link. Refresh and sign in again: no previously deleted name should return.
2. Open `/messes`; add a real location with your own name, capacity and timezone. The sidebar should show that location and the relevant operational screen should open. Rename it and confirm the sidebar updates after refresh.
3. With two locations, use the labelled sidebar selector to switch between them. Check that the page reloads scoped data rather than retaining another branch's forms/results. Refresh: the selected identifier should be reconciled against the server.
4. For an account awaiting approval, use **Set up business location**. Configuration should work for its owner, while operations, trials and checkout remain unavailable. Verify approval separately through the platform-admin panel.
5. Test a freshly confirmed synthetic owner account: there must be no invented sample locations. Existing accounts are not cleaned/reset by this change.
6. Optionally stop only your API terminal while the app is open, then trigger a reload/refetch. Expect a location loading error with Retry, not an empty-business claim or usable stale operational screen. Restart the API and retry.
7. Confirm permanent Delete and location-status controls are disabled. Owners may inspect **Closure checklist**, but there is deliberately no archive button yet; do not delete records to simulate archival. See [transactional onboarding and discovery](TRANSACTIONAL_ONBOARDING.md).

## Evidence and remaining work

Mocked tests cover location reconciliation/persistence, rendered empty/error/loading states, owner/staff/tenant denial, pending setup, deletion/status protection, sample-free provisioning and read failures. No live database writes, schema migrations or full app builds are required for these tests. Real device, network and database acceptance remains manual or requires a separately scoped isolated test database.

The initial phase left PLT-02 incomplete. A subsequent [transactional implementation](TRANSACTIONAL_ONBOARDING.md) replaced sequential creation, verified rollback/retry/concurrency and installed migrations 021/022 without resetting existing records. Real email/device acceptance and operator handling of legacy conflicts are still needed before certifying ACC-01 end to end.

PLT-07/PLT-08 and ACC-03/ACC-07 remain incomplete. Discovery and the subsequent [active → closing controls](LOCATION_CLOSING.md) are available; complete recorded obligation/refund/transfer resolution, history/export access, guest-link revocation and transactional archival are still needed. Disabling destructive deletion is a safety measure, not an archive implementation.

Full endpoint/RLS/action-level permission audits, immediate permission revocation, trial activation/configuration gates, progressive billing-contact setup and product-aware navigation remain separate acceptance work. Selector filtering does not certify all legacy operational routes. Automatic real-time cross-tab location synchronization is not claimed.
