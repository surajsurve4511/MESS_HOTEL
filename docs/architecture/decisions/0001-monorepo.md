# ADR 0001: one repository, distinct product modules

**Date:** 2026-10-02<br>
**Status:** Accepted repository direction by Suraj; behavioural SRS policies retain their own decision status.<br>
**Author:** Codex

## Context

Three products share identity, organizations, locations, team access, SaaS subscriptions and administration. Separate repositories would duplicate this foundation and complicate shared-kitchen operations. Existing applications have different React/Vite/Next versions and retain their supported toolchains.

## Decision

Use npm workspaces in one repository:

```text
apps/
  website/                 Next marketing site
  workspace/               Customer React application
    src/platform/          Identity, team, locations, product workspace
    src/products/          Mess, restaurant, room-service screens
  admin/                   Platform-owner React application
  api/
    src/platform/          Identity, security, team, locations, subscriptions
    src/products/          Product route modules
    src/operations/        Shared menu, inventory, ordering and reports
    src/tests/             Existing isolated tests and labelled legacy suites
packages/
  ui/                      Shared orange/navy theme
  contracts/               Shared runtime payload schemas and inferred types
  product-catalogue/       Definitions and current pure access rules
database/migrations/       Existing numbered migrations, unchanged SQL
docs/                      Authored handbook and generated developer reference
archive/                   Retired root client and local-auth API sources
```

One API deployment serves the product modules. Supabase is one tenant-isolated data/auth platform. A product never grants access merely because its code is in the application. A shared kitchen preserves the source transaction/product identity.

Packages must not import application code. Product-specific code must not import another product's internals; cross-product work uses the shared operations boundary. Browser code must not import API code or private configuration. The extracted catalogue keeps current access behaviour; it does not silently introduce the SRS's proposed grace policy.

## Relocation and compatibility

The website moved from `messmaster/website` to `apps/website`, the main app from `messmaster` to `apps/workspace`, and admin from `admin-panel` to `apps/admin`. The former main app's server is now `apps/api/src`. Routes are grouped by business responsibility; helper/service extraction within large existing routes is subsequent SRS implementation work. Existing feature adapters and legacy general pages remain visible in the tree until their callers can be migrated safely.

The root `npm run dev` retains ports 3000, 5173, 5175 and 3001. Root/serverless compatibility entrypoints delegate to the same Supabase API. Environment configuration is `apps/api/.env` for private server values and `apps/workspace/.env` for public Vite values. Never start archived local-auth code.

## Consequences

One dependency lock and workspace-aware commands support reproducible installation. App-specific framework/tool versions remain scoped; do not force all apps to use one React/Vite version during relocation. Architecture changes are independently testable from commercial-rule changes. Moving routes is not evidence that every SRS requirement is implemented.

No database migration is applied by the restructuring. Future schema changes retain the original migration order, scope checks and test-fixture safeguards. Deployment settings must reference the new application roots; deploying the site requires a separate actual deployment step.
