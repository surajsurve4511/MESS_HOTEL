# HospitalityOS customer workspace

This React/TypeScript app serves the three products. `src/platform` holds identity, team, locations and product management; `src/products` holds mess, restaurant and room-service screens. Shared general pages and contract adapters remain until subsequent SRS feature extraction.

Use root `npm run dev` for the full platform, or `npm run dev --workspace @hospitalityos/workspace` for this app. Public configuration belongs in `.env` here; backend secrets live in `apps/api/.env`. Current login uses Supabase with account creation/confirmation/recovery and no default credentials.

The previous large README is retained as historical material in `docs/archive/WORKSPACE_LEGACY.md`. Its demo credentials, older setup instructions and completion labels do not define this application.

See [documentation index](../../docs/README.md), [SRS](../../docs/requirements/HOSPITALITYOS_SRS.md) and [repository boundaries](../../docs/architecture/decisions/0001-monorepo.md).
