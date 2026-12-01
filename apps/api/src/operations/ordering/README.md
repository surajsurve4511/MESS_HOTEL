# Shared ordering adapters

Codex, 8 October 2026. Legacy POS, public, kitchen and tab adapters coexist with product-owned routes. Every reachable path requires independent product/action/location/resource checks; hiding a screen is insufficient. `kitchen.routes.js` now checks `orders:TransitionKitchen` at the stored POS order's location before a location-bound update.

See the [authority matrix and unaccepted work](../../../../../docs/operations/OPERATING_AUTHORITY.md). The kernel's complete atomic order/stock/payment, durable kitchen/printing and guest capability acceptance remains open. Do not assume one patched kitchen path certifies every POS/public/tab alias.
