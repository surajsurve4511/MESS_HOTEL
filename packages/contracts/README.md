# Shared contracts

Runtime Zod schemas and inferred TypeScript types used across product clients. Current exports describe product metadata and subscription payloads. Keep schemas independent of React, Express, credentials and database clients. New endpoint contracts should become the source for validation and HTTP documentation together.

Financial/service exports include `collections`, `fixed-contracts` and `cancellations`. Cancellation receipts guarantee unchanged financials and bind the owner, contract, key, reason and effective date to the input. They must never be interpreted as refund receipts. Runtime schemas, declaration types and the foundation OpenAPI contract are updated together.

`credit-notes` adds reviewed balance snapshots, exact paise debt/liability calculation and owner decision receipts with `moneyReturned: false`. Collection receipts may now include `creditPaise`; missing means zero for preserved historical receipts. Original billed = received + fee credits + remaining at a new collection. Credit-note receipts separately permit received money exceeding adjusted charges and explicitly expose the liability.

`restaurant-actions` preserves the existing restaurant target-status policies and shares explicit permission checks, transition/reason input, strict capability query and response schemas. It grants no identity or location authority by itself; callers must use persisted resource-scoped grants. See [restaurant authority](../../docs/operations/RESTAURANT_ACTION_AUTHORITY.md).
