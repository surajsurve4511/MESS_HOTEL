# Thermal printing

Codex, 16 October 2026. `restaurantPrint.routes.js` returns scoped receipt/KOT ESC/POS files; `escpos.js` accepts bounded printable ASCII and fixed printer commands only. The API never opens a printer socket. The operator-side `scripts/print-thermal.mjs` makes one explicit local TCP submission and treats uncertainty as unresolved.

See [setup and qualification limits](../../../../../docs/operations/PMS_AND_PRINTING.md). Unit tests do not certify a physical printer.
