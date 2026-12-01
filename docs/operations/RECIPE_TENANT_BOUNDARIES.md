# Recipe tenant boundaries

Updated 16 October 2026. This addresses one concrete application-boundary gap associated with the audit's CRIT-04 administrative-client risk. It does not migrate the API to per-user RLS or complete the endpoint authorization audit.

## Current behavior

Dish creation and recipe replacement verify all supplied ingredient IDs against `ingredients.org_id` for the authenticated business before mutating the dish or recipe. An unavailable or foreign ingredient receives the same generic 400 response; a failed or malformed ownership lookup fails closed with 503. Duplicate IDs are rejected during request validation. Empty recipes remain valid for clearing a recipe; omitted recipes preserve it.

Recipe insert/delete failures no longer produce a successful save response. A failed final creation read also returns an error. Because dish/recipe writes still use multiple requests, such errors can follow a partial commit: callers must reload the dish and verify its state rather than assume a rollback occurred. Atomic creation/replacement needs a separately verified database transaction and concurrency acceptance.

Dish deletion includes both dish ID and authenticated organization in its final query. It no longer deletes recipe rows separately. The checked-in schema defines `dish_ingredients.dish_id` with `ON DELETE CASCADE`; dependent recipe removal therefore belongs to the parent deletion statement. A failed parent deletion must not be preceded by a successful recipe deletion. The hosted constraint catalogue was not inspected in this change.

## Verification and limits

The API unit suite includes actual route execution against synthetic mocked persistence for foreign/missing/mixed ingredient IDs, ownership lookup failure, duplicates, valid creation/replacement, clearing recipes, write/read failures and organization-scoped deletion. No production credentials or real ingredient records are used.

Before deployed acceptance, verify the schema relationship and exercise these cases with controlled fixtures in an approved test environment. Confirm that one business cannot link another business's ingredients, and that a dish blocked from deletion retains its recipe. This change does not repair historical cross-business links, add a database composite ownership constraint, prove concurrent replacement safety, or establish staff action-policy completeness. The administrative client continues to bypass RLS; other route families require their own checks.

## Menu and shopping-list follow-up

Menu-slot writes now accept unique dish UUIDs and verify that every supplied dish belongs to the authenticated business before creating a week or modifying a slot. Lookup failures stop the save. Existing slot updates retain both slot and verified week predicates. This does not make concurrent publish/edit requests transactional.

Shopping-list recipe reads now use inner relationships to both `dishes` and `ingredients`, filtered by the authenticated organization. This prevents legacy or malformed menu references from exposing another business's recipe/ingredient details through this read path. Filtered-out historical links are not repaired by the query and must not be interpreted as a complete recipe.

Menu/week/slot and inventory/recipe/stock read failures now return an error rather than a fabricated empty result or zero stock. Explicit zero portions and reorder thresholds remain zero across menu saving, the slot editor, shopping calculations and the inventory dashboard. Portion counts must be nonnegative integers.

The dedicated `menuInventory.unit.test.js` suite exercises actual route stacks with mocked persistence and location access. Its query assertions check PostgREST relationship filters; they do not establish hosted relationship/schema compatibility or real RLS. Deployed API and real PostgREST acceptance remain required. Historical-link cleanup, full staff action authorization, transactional menu lifecycle and menu-deletion/history retention remain separate work.
