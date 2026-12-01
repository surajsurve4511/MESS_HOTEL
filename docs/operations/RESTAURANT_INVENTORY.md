# Restaurant ingredients and stock

Codex, 14 October 2026. Restaurant owners and location administrators/managers can open **Ingredients & Stock** at `/restaurant/inventory`. Waiter and chef navigation does not show this screen. The API independently checks the restaurant subscription, organization and current selected-location authority.

## Current build

Add an ingredient with a name, category and stock unit (`kg`, `g`, `L`, `ml`, `piece`). Ingredients belong to the business; stock belongs to the selected location. Unknown or missing stock remains **Not recorded**, rather than being displayed as a verified zero. Existing recipes can use the ingredient catalogue through the current dish editor.

Record received stock, used stock or waste in the ingredient's saved unit. The database function commits stock, transaction history and a retry receipt together. Insufficient stock is rejected without clamping the balance to zero. It does not convert units, deduct recipe stock automatically, receive purchase invoices or return cooked food to raw ingredients. Those require separate implementation and accounting acceptance.

The browser saves the exact request in session storage before sending it. Ambiguous responses pause new changes and provide **Retry saved request**, which reuses the same identity and payload. Storage failures stop writes. The retry draft belongs to the actor, business and location and survives reload in that tab. A discarded tab or another device requires reconciliation against history; opening a new tab does not deduplicate independently created human intentions.

Legacy `/api/inventory/stock-in` and `/stock-out` now return 410 instead of executing non-atomic read/update/history writes. Ingredient deletion preserves related history and refuses referenced ingredients; stock units cannot be reinterpreted through the old edit endpoint. The new restaurant workflow uses `/api/restaurant-inventory`. Supplier purchasing, shared finite meal availability and automatic recipe consumption are not certified by this change.

## Installed database change

[Migration 034](../../database/migrations/034_restaurant_inventory.sql) was **installed and independently verified on 14 October 2026**, under the owner's subsequent enable-and-verify instruction. It adds `restaurant_inventory_requests`, `restaurant_inventory_assert` and `restaurant_inventory_apply`. Receipt access is server-function-only: RLS enabled, no browser policies, no realtime publication and no direct service-role table privileges. Receipts preserve ingredient and location references with restricted deletion. Existing inventory and financial records are not rewritten. Installed SQL is immutable, including its historical prepared-artifact header.

The exact artifact SHA-256 is `f802b9c9af7c19aa0155badf6e2b80b2b987a644ab69e5eb191e832d1eaa16ec`. Twenty-two isolated PostgreSQL checks passed, including concurrent additions/retries and forced ledger failure rollback. The target rehearsal checked the installed 033 catalogue, created the new objects inside a transaction, validated their access, and rolled back successfully. No stock function was invoked on the hosted project.

The authorized installation used the reviewed fingerprint and retained existing data:

```sh
node apps/api/scripts/supabase-products.mjs --install-restaurant-inventory --keep-existing-data --sha256=f802b9c9af7c19aa0155badf6e2b80b2b987a644ab69e5eb191e832d1eaa16ec --project=axhuylprunsmngrmknwp
```

Independent metadata-only verification checks installed 033 protections, both exact 034 function bodies, signatures, search paths and effective function permissions; it also checks receipt columns, keys, restricted-delete references, RLS and effective table/column permissions. It invokes no inventory function and reads no retained stock/member records:

```sh
node apps/api/scripts/supabase-products.mjs --verify-restaurant-inventory --project=axhuylprunsmngrmknwp
node apps/api/scripts/restaurantInventoryVerification.test.mjs
```

Ingredient creation and reads use existing tables. The stock schema is now available, but compatible API/client deployment still needs confirmation for revision `1fa881a`. Perform scoped manual ingredient creation, stock receive/use/waste, same-request retry, changed-location and insufficient-stock journeys. Hosted metadata checks and isolated automated tests do not certify those journeys or paid production. Do not reapply migration 034; forward corrections require a separately reviewed migration.

See [implementation progress](../implementation/PROGRESS.md), [historical preparation evidence](../testing/restaurant-inventory.evidence.json) and [installation evidence](../testing/restaurant-inventory-installation.evidence.json).
