# DineMaster module

Prepared by Codex, 2 October 2026. Target: order → kitchen → service → bill → collection.

Client pages are in `apps/workspace/src/products/restaurant/`; staff/guest API routes are in `apps/api/src/products/restaurant/`. Existing POS/tabs/KDS execution routes are in shared operations and still require the SRS entitlement/transaction audit.

Use [SRS section 7](../../requirements/HOSPITALITYOS_SRS.md#7-dinemaster-requirements), DIN-01 through DIN-14, and applicable F0/OPS requirements. Order fulfilment and payment are independent states. Printer/offline expectations must be qualified with each buyer before launch.

Orders/KDS now use bound, serial authenticated API polling with visible verification failure. Raw browser subscriptions are removed in source. The five-table SQL access/publication proposal is uninstalled; full realtime/financial/action acceptance remains open. See [core rollout and limits](../../operations/RESTAURANT_CORE_AUTHORITY.md).

Seven core mutation APIs now require existing action permissions at the stored location; server hints drive order/KDS controls. This remains partial IMP-02 evidence; financial atomicity and all other restaurant channels remain open. Read [action scope and rollout](../../operations/RESTAURANT_ACTION_AUTHORITY.md).


Current rollout: migration 032 installed the earlier core access proposals. The new staff acceptance, monthly billing and sequence proposals remain uninstalled. Staff entry now persists a request ID before sending, retries the exact saved payload and reconciles cancellation against concurrent creation. See [staff retries](../../operations/STAFF_ORDER_RETRIES.md); this is partial DIN-04/DIN-12 acceptance, not full dispatch/stock/offline certification.

## Guest table ordering

The guest browser page is `apps/workspace/src/pages/customer/QRMenuPage.tsx`; guest API routes are in `apps/api/src/products/restaurant/guest.routes.js`. The `/q/:messId/:tableId` journey starts a table session, browses the menu, submits orders, polls status and accepts feedback. See [guest authority](../../operations/GUEST_ORDER_AUTHORITY.md) and [guest API contract](../../api/guest-orders.openapi.json).

Guest ordering code does not provide guest online checkout: settlement remains a staff workflow. AR previews depend on configured dish assets. Browser/device journeys, expiry/reconnection behavior and deployed HTTPS QR acceptance require recorded manual verification; the code and unit tests do not establish production acceptance.
