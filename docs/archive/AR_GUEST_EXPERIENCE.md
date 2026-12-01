# HospitalityOS guest AR experience

Implemented in the more developed `messmaster/` application. The repository-root application is an older implementation and does not contain the new feature.

## Open the standalone demo

From the repository root:

```sh
cd messmaster
npm ci
npm run dev:ar
```

Open `http://127.0.0.1:5175/experience`. The route runs without Supabase credentials, an API server or a database. Other application routes still require the existing environment configuration. Search the menu, switch the dish preview, rotate/zoom the models, and review a sample order. The sample order stays in page memory and never reaches a kitchen or payment system.

The original procedural thali, gulab jamun and chai models are included under `messmaster/public/models/`. Regenerate them with `node scripts/generate-ar-models.mjs`. Their dimensions are illustrative; they are not scans of a hotel's actual dishes.

## Configure a real dish

1. Apply `messmaster/server/migrations/015_dish_ar_assets.sql` to the intended development database using your normal migration process. The migration adds two nullable columns and is safe to repeat. It has not been applied to a live database as part of this change. Existing `db:schema` does not apply migrations automatically.
2. Start the configured restaurant application and API. Open the Dish Library/Menu and edit a dish.
3. Supply a publicly reachable HTTPS GLB URL in **3D & AR preview**. Optional USDZ supplies a prepared Apple Quick Look asset. Safe `/models/filename.glb` and `/models/filename.usdz` paths are supported for assets served by the frontend.
4. Use operator-approved models exported in metres at the real portion size. Configure the asset host's CORS for the application, keep assets small, and avoid expiring signed URLs for permanent menu configuration.
5. Save and open an existing guest menu: `/qr/:tableId` or `/m/:messId`. A **3D / AR** control appears only on dishes with valid GLB metadata. The preview's **Add to order** action continues through that menu's existing cart/customisation flow. Clearing a URL and saving removes it.

Both initial restaurant QR session data and later menu reads carry the AR metadata. Asset files are loaded in the browser; the server does not fetch arbitrary URLs. Existing organisation ownership checks protect dish configuration. URL validation rejects executable schemes, protocol-relative URLs, embedded credentials, control characters and unsupported extensions.

## Phone and deployment requirements

The viewer bundles pinned Google `model-viewer` 4.3.1 and loads it in a separate chunk. Ordinary guest menus load the viewer only when a preview opens. The standalone experience loads its hero viewer when opened. A model load failure gives a retry message and leaves ordering available.

AR is offered after capability detection on a secure context. The viewer uses WebXR, Android Scene Viewer and Apple Quick Look; the latter can convert GLB automatically or use a matching USDZ. HTTPS and actual device compatibility matter. A phone cannot reach another machine's `localhost`, and native Scene Viewer must be able to fetch the model URL. Hotel LAN HTTP alone is insufficient for WebXR. Test a public HTTPS deployment on supported Android and iPhone devices before advertising phone AR. Desktop 3D checks do not verify camera permissions, surface placement or native handoff.

Guest dialogs use the browser's modal dialog behavior for keyboard focus and Escape dismissal. The sample page includes responsive layouts, a reduced-motion preference and explicit demo labels.

## Verification and operational limits

```sh
cd messmaster
npm run build
npm run test:ar
```

The focused tests mock database access and exercise asset validation, tenant filtering, create/edit/clear/omission behavior, public and QR reads, stored-price/quantity checks, frontend/server validation parity, and sample-menu filtering. They do not access a live database.

The production build succeeds. The repository-wide lint command has substantial existing failures across old frontend and website files; the new AR components and standalone experience pass targeted lint. Physical phone AR remains a deployment acceptance check.

Before a paid pilot, address observed ordering limits: legacy `/api/public/order` writes order lines and inventory through independent requests, can ignore child-write failures, and lacks retry idempotency. The latest checked-in restaurant ordering SQL also needs review of dish organisation scoping, idempotency lookup scoping and RPC execution grants; deployed database behavior may differ. Existing menus use `est_cost_per_portion` as their price source, so an operator must approve selling prices. The presence of the tabs module does not establish hotel room-folio settlement. The AR feature does not resolve these operational release gates.

For the buyer, pricing hypotheses and pilot plan, see [India hospitality opportunity](INDIA_HOSPITALITY_OPPORTUNITY.md). For supported AR behavior, see [Google model-viewer AR documentation](https://modelviewer.dev/examples/augmentedreality/) and [Scene Viewer documentation](https://developers.google.com/ar/develop/scene-viewer).
