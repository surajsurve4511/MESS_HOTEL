# StayServe module

Prepared by Codex, 2 October 2026. Target: verified stay → guest order → delivery → service folio → checkout.

Client staff/guest pages are in `apps/workspace/src/products/room-service/`; API routes are in `apps/api/src/products/room-service/`. The existing client contract adapter remains in `src/features/products/roomService.ts` pending further extraction; it is part of the generated developer reference.

Use [SRS section 8](../../requirements/HOSPITALITYOS_SRS.md#8-stayserve-requirements), STY-01 through STY-13, and applicable F0/OPS requirements. Current standalone service folios do not constitute full accommodation accounting or a PMS connector. StayServe includes the food fulfilment tools required for its own orders.
