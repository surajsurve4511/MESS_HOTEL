# Restructuring implementation record

Prepared by Codex, 2 October 2026. This records structural work against the SRS; it does not mark the foundation/business releases complete.

| Related SRS requirements | Delivered in this change | Remaining acceptance |
| --- | --- | --- |
| PLT-06, IAM-03 | Separate source modules; shared contracts/catalogue; subsequent [product-specific workspaces](../operations/PRODUCT_WORKSPACES.md), entry guards and additional legacy/public entitlement gates | Complete endpoint/tenant/location/action permission audit and full business-workflow acceptance |
| PLT-11 | Shared existing theme exported by the UI package; all app styles import it | Manual visual/device acceptance and subsequent shared component extraction |
| INT-01 | Shared current runtime schemas/types and clear API module ownership | Endpoint-specific OpenAPI contracts, versioning and response schemas |
| NFR-11 | Existing migration SQL relocated without being applied; prior source/dependency history preserved | Additive migrations for new business rules, scoped rehearsal and deployment verification |
| NFR-12 | Explicit isolated unit command, one API worker, import isolation and structural/document checks | Transactional concurrency, direct-access denial and full release acceptance suites |
| NFR-14 | Root development supervisor resolves workspace dependencies; private/public environment files separated; serverless/root entrypoints use the Supabase API | Manual restart/full application acceptance and deployed HTTPS guest verification |

## Documentation coverage

The indexed handbook and SRS/business/product/operation guides are maintained Markdown. TypeDoc produces a local HTML handbook from curated function/type entrypoints plus selected maintained documents. This initial scope does not cover every route or replace required API schemas. Old commercial reports and the former long client README are archived because they contain superseded source-sale/demo/completion guidance.

## Verification discipline

Record actual command results in handoff/review. Source-path checks are read-only. Unit tests use mocks/pure data. Test-mode API imports skip the existing storage-bucket initializer; normal application startup retains its earlier behaviour. No schema migration is part of this change. Browser/cursor testing remains manual and heavy application builds are deferred under the user's resource preference.

Location selection, empty onboarding and deletion protection have a [separate record](../operations/LOCATION_FOUNDATION.md). [Transactional bootstrap and closure discovery](../operations/TRANSACTIONAL_ONBOARDING.md), then [active → closing and retention guards](../operations/LOCATION_CLOSING.md), have installed, tested migrations. Complete contract/refund/transfer and safe archival remain open. Moving code into its owner module does not implement these behaviours automatically.

## Dependency follow-up

Existing direct application versions were preserved from earlier locks rather than intentionally upgraded. npm reported deprecated inherited packages, including `xss-clean` and `uuid`, during resolution. The 16 October remediation removed `xss-clean` and the unused Stripe SDK from the active root lockfile and API manifest; historical locks remain archival records. Other dependency findings require individual review. The root lock is authoritative; previous individual app locks are kept under `archive/dependency-locks`.
