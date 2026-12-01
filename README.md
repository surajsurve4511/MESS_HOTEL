# HospitalityOS (`MESS_HOTEL`) — Free Open-Source Mess, Restaurant & Hotel Operations Platform

[![License: AGPL v3](https://img.shields.io/badge/License-AGPLv3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)
[![Monorepo: Next.js + React + Express](https://img.shields.io/badge/Stack-Next.js%20%7C%20React%20%7C%20Express%20%7C%20Supabase-blue.svg)](apps/)
[![Products: MessMaster | DineMaster | StayServe](https://img.shields.io/badge/Products-MessMaster%20%7C%20DineMaster%20%7C%20StayServe-orange.svg)](packages/product-catalogue/)

![HospitalityOS Architecture](docs/architecture.png)

> **Free, open-source hospitality operations monorepo** uniting **MessMaster** (mess/tiffin operations), **DineMaster** (restaurant POS), and **StayServe** (hotel PMS) with an **immutable money ledger, linked reversals, durable jobs, event outbox, idempotent API contracts, and Supabase RBAC**.

- **License:** `AGPL-3.0-or-later` ([LICENSE](LICENSE)) | **Cite:** [CITATION.cff](CITATION.cff) | **Contribute:** [CONTRIBUTING.md](CONTRIBUTING.md)
- **Commercial Licensing:** Contact **Suraj Prakash Surve** (`@surajsurve4511` / [surajsurve4511.github.io](https://surajsurve4511.github.io))
- **Tags:** `#hospitality-os` `#mess-management` `#restaurant-pos` `#hotel-pms` `#immutable-ledger` `#nextjs` `#react` `#supabase` `#open-source`

---

HospitalityOS helps hotel, restaurant and mess owners manage their daily operations through independently implemented software. The owner confirmed this scope on 31 October 2026. QloApps integration has been removed. Hotel discovery and marketplace features are outside the product scope.

Release status reviewed **1 November 2026**: the register still records **0 of 35 parent work packages accepted**. Local pilot evidence and partial hosted verification do not establish paid-production acceptance. The [current release status](docs/implementation/CURRENT_STATUS.md) is authoritative for dated verification checkpoints and remaining gates; the [traceability register](docs/implementation/traceability.json) tracks parent acceptance.

One repository serves MessMaster, DineMaster and StayServe with shared Supabase authentication, staff access and subscriptions. The existing orange/navy design is retained. AR is deferred.

Approved first-pilot scope: **fixed-period MessMaster**. DineMaster and StayServe are previews. See the [client demo and release guide](docs/operations/CLIENT_DEMO_AND_RELEASE.md) for the walkthrough, known limitations and mandatory paid-launch gates. The project is not yet certified for paid production use.

## Run

From this repository:

```sh
npm run setup  # Fresh checkout: install locked workspace dependencies
npm run dev
```

Open http://localhost:3000. Customer workspace: http://localhost:5173; platform admin: http://localhost:5175; API: http://localhost:3001. The local environment values were preserved during restructuring. Fresh installations configure private values in `apps/api/.env` and public values in `apps/workspace/.env` using the supplied blank examples. There are no default login credentials.

For a client introduction, open **http://localhost:3000/demo**. It contains three read-only, clearly labelled synthetic product walkthroughs and requires no credentials or database seed. The real authenticated application remains separate. Rehearse the [manual demo checks](docs/operations/CLIENT_DEMO_AND_RELEASE.md#manually-check-the-new-ui-on-your-device) before presenting.

If older development servers are still running, stop their terminal command and restart from this root. Do not use the former app directories for new commands. Ctrl+C stops the supervised services; busy ports are reported rather than forcibly cleared.

## Repository

| Directory | Responsibility |
| --- | --- |
| `apps/website` | Next.js marketing site |
| `apps/workspace` | Customer application with distinct product/platform modules |
| `apps/admin` | Platform-owner client management |
| `apps/api` | Express/Supabase platform, product and shared-operation modules |
| `packages/ui` | Existing shared theme |
| `packages/contracts` | Runtime payload schemas and TypeScript types |
| `packages/product-catalogue` | Product definitions and pure access rules |
| `database/migrations` | Existing migrations; relocation applies no SQL |
| `docs` | Business/SRS, architecture, operation, testing and product guides |
| `archive` | Retired root client/local-auth API history |

See the [documentation index](docs/README.md), [SRS](docs/requirements/HOSPITALITYOS_SRS.md) and [architecture decision](docs/architecture/decisions/0001-monorepo.md). Folder separation establishes ownership; remaining SRS behaviour is delivered and verified in its release order.

For remaining work, start with the [AI implementation completion plan](docs/implementation/README.md): 35 work packages map all 123 SRS requirements, with dependencies, business safeguards and a [signed production/sales stopping point](docs/implementation/RELEASE_GATES.md). This is a completion plan, not a declaration that those features have passed acceptance.

## GitLab and Vercel

The deployment workflow is **feature branch → GitLab merge request → verified Vercel preview → merge to `main`**. Import `surajsurve4511/mess` into Vercel from the repository root (`.`), with the Vite preset, Node.js `24.x`, install command `npm ci --include=dev --ignore-scripts`, build command `npm run build --workspace @hospitalityos/workspace` and output `apps/workspace/dist`. Local Node is pinned to `24.15.0` in `.nvmrc`; CI uses the Node 24 major through `node:24-bookworm`. The root configuration serves the customer workspace and API together. Configure the host environment values and complete the historical credential rotation described in the [deployment guide](docs/operations/VERCEL_DEPLOYMENT.md); a Vercel connection to this chat is optional.

Commit and push all required changes before deployment: Vercel builds the selected GitLab commit. Native Git-triggered deployment does not automatically wait for GitLab CI, so protect `main`, require passing pipelines before merge, and verify the preview for the same commit. Database migrations are applied and verified separately. A successful build is not paid-production certification; hosted verification and the release gates remain required.

## Verification and generated documentation

```sh
npm run check:structure
npm run docs:check
npm run test:unit
npm run docs:build
```

Or run `npm run check:demo` for source checks, unit tests and all three frontend typechecks in sequence with bounded Node memory. This does not build production bundles, operate your browser or access the shared database.

TypeDoc generates `docs/generated/index.html` from selected source comments/types and authored documents. See the [documentation workflow](docs/architecture/DOCUMENTATION.md). Root unit tests are explicitly isolated; legacy broad/live-database tests and seed scripts are excluded.

Full frontend builds, browser/device testing and load testing are separate checks. Browser testing remains manual for this workspace. Never paste private configuration or commit environment files/key exports.
