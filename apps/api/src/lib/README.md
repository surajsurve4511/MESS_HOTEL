# Shared API helpers

`authz.js` resolves persisted resource locations and current operating/action authority. Middleware preflight is insufficient without the downstream resource check; policy evidence must come from the actual location, without merging grants.

`orderStateMachine.js` retains the restaurant lifecycle and legacy related-entity synchronization. Staff/kitchen calls require explicit permission evidence; restaurant API callers carry a verified location into the order read/write and KOT synchronization. Related KOT/table/session queries use that location too. Internal system/customer exemptions and complete transactional financial/audit recovery remain separately required. See [restaurant action authority](../../../../docs/operations/RESTAURANT_ACTION_AUTHORITY.md).

Other retained helpers have their own acceptance obligations. These helpers do not certify native transactions, complete inventory/billing/export integrity, hosted RPC authority or paid release.
