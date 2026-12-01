# MessMaster module

Prepared by Codex, 2 October 2026. Target: member contract → meal planning/cutoff → redemption → statement → renewal.

Client pages are in `apps/workspace/src/products/mess/`; API routes are in `apps/api/src/products/mess/`. Location management belongs to the platform, not exclusively to a mess. Shared inventory remains under API operations.

Use [SRS section 6](../../requirements/HOSPITALITYOS_SRS.md#6-messmaster-requirements), MES-01 through MES-18, and applicable F0/OPS requirements. Fixed-period fees and prepaid meal units have separate policies; skips do not silently refund a fixed fee. Full cutoff/credit-ledger behaviour is planned work, not implied by the existing attendance routes.

The [5 October fixed-contract and renewal increments](../../operations/FIXED_MEMBER_CONTRACTS.md) implement frozen terms and one bill per purchase, explicit manager credit approval and date-specific paid access. Renewals retain the same fixed-period member identity and reject overlapping periods. Legacy records are not converted. Later increments add prospective service cancellation and [bounded owner fee credits](../../operations/MEMBER_ADJUSTMENTS.md); they do not return money. Complete corrections/refunds, member self-service and session/meal-pack ledgers remain open. See IMP-14–18 in the [remaining implementation register](../../implementation/TASKS.md).
