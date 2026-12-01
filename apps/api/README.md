# HospitalityOS API

One Express/Supabase API serves three product modules. `src/platform/` owns identity, locations, roles, subscriptions and platform administration; `src/products/` owns mess, restaurant and room-service routes; `src/operations/` owns shared execution helpers/routes. Existing large route handlers are preserved during relocation; service-level business-rule extraction follows the SRS.

Private environment values belong in `.env` in this directory. Use root `npm run dev` to start the whole platform, or `npm run dev --workspace @hospitalityos/api` for this API alone. Database migrations live in `database/migrations` at the repository root. Guarded operator scripts are in `scripts/`; invoke them from this app with an explicit Supabase project reference. Do not run seed/broad legacy tests against pilot data.

See [documentation index](../../docs/README.md), [SRS](../../docs/requirements/HOSPITALITYOS_SRS.md) and [testing](../../docs/testing/README.md). `npm run test:unit` in this app runs only the enumerated isolated suites, with one worker.

Production and Vercel startup require explicit host configuration, including a stable `JWT_SESSION_SECRET` of at least 32 bytes. Startup no longer provisions storage buckets. See [startup, image uploads and explicit storage setup](../../docs/operations/API_STARTUP_AND_IMAGES.md).

Migration 033 is installed and independently verified on `axhuylprunsmngrmknwp`, providing atomic staff creation/confirmation, durable staff retry/cancellation records, serialized legacy invoice generation and full-width order numbers. See [installation evidence](../../docs/testing/billing-order-installation.evidence.json) and [operating instructions](../../docs/operations/BILLING_AND_ORDER_ATOMICITY.md). All installed SQL through 033 is immutable. Deploy the matching workspace and API together: staff creation requires the client's persisted request ID. Vercel is the selected provider; project association/public URL and application deployment remain pending. Database verification does not certify hosted business flows or paid production.
