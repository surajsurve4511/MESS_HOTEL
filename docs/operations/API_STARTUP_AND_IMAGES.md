# API startup and menu images

Codex, 10 October 2026. These corrections cover existing server startup, QR signing and dish-image uploads. They do not certify paid release, hosted deployment or the complete storage/tenant authority matrix. See [HTTP contract](../api/image-uploads.openapi.json), [evidence](../testing/api-startup-images.evidence.json) and [execution record](../implementation/PROGRESS.md).

## Startup configuration

Production (`NODE_ENV=production`) and Vercel processes require explicit `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `JWT_SESSION_SECRET` in the host's private environment. They do not load either checkout `.env` fallback. The guest signing key must contain at least 32 UTF-8 bytes excluding surrounding whitespace for validation; the exact configured value signs tokens. Use one securely generated key across instances. Do not place it in a browser environment variable, source or chat. Replacing it invalidates existing signed capabilities; do not rotate incidentally during deployment.

Development/test may still load local configuration and use the warned ephemeral signing fallback. Guest cleanup timers remain scheduled but no longer keep an otherwise idle process alive. Importing the production/serverless app performs no storage provisioning or other provider requests and does not open a listener. A normal standalone server still opens its configured listener.

Run `npm run test:production-startup` for four isolated subprocess checks. They use only synthetic environment values and reject network/listening attempts. Successful imports must exit naturally; missing host configuration must fail instead of reading checkout secrets. This proves local startup behavior, not host packaging/routing or live requests.

## Explicit storage setup

API startup no longer lists or creates storage buckets. Existing `dish-images` files and policies are preserved. The operator command binds its supplied project reference to the private configured Supabase HTTPS URL before making any request:

```sh
node apps/api/scripts/setup-dish-images.mjs --check --project=<configured-project>
```

This verifies the fixed `dish-images` bucket is public, has a 5 MiB limit and allows exactly JPEG, PNG, WebP and GIF. Public images are menu content; do not put private documents here. A missing bucket or mismatched policy fails without changing anything. Provider denial/outage is never interpreted as permission to create a bucket.

If provisioning this menu-image bucket is the intended operator action, the separate creation command is:

```sh
node apps/api/scripts/setup-dish-images.mjs --create-public-menu-bucket --project=<configured-project>
```

Creation requires a confirmed missing-bucket response and is followed by persisted-policy verification. Existing compliant buckets are reused. Existing policy mismatches stop for review; the command never changes visibility, rewrites objects or grants client write access. An uncertain create response fails without automatic retry. Re-run the read-only check to reconcile its outcome. Neither command was run against the hosted project in this change. `npm run test:storage-setup` runs 14 synthetic operator checks without contacting Supabase.

## Upload behavior

The previous workspace client sent multipart data to an endpoint that always rejected it. It now sends raw JPEG/PNG/WebP/GIF bytes with the corresponding Content-Type and current bearer credential. The API verifies current identity, active business and Mess/restaurant access before its raw upload parser. It limits raw bodies to 5 MiB on standalone hosting and 4 MiB on Vercel, checks the declared image signature and saves under a server-generated `business-UUID/object-UUID.extension` path with overwrite disabled. Client filenames or supplied business IDs cannot select a path. The browser uses the same shared limit and the build's platform marker, so an oversized Vercel image is rejected before fetch. See [deployment configuration](VERCEL_DEPLOYMENT.md).

The legacy `/api/upload/url` base64 endpoint remains available with strict canonical base64 and the same image/path checks. Its JSON request still has the global 1 MiB ceiling; use raw upload for larger images. Multipart/SVG/HTML are rejected. Signature checks are not full decoding, malware scanning or moderation. Fine-grained menu-write permissions and direct Storage RLS remain part of the wider authority acceptance; this correction retains the existing dish-management HTTP scope.

Storage error, malformed success, mismatched returned path or missing HTTPS URL produces an unavailable response and no successful image receipt. Raw provider diagnostics are not returned or logged. A lost upload response can leave an unattached object; no automatic deletion or retry deduplication is claimed. Bucket policies and orphan retention require their own verified operator workflow.

## Evidence and remaining checks

The automated tests cover real raw-parser/handler execution with mocked storage, frontend request/response behavior, cross-instance guest signing, explicit bucket provisioning refusal, and real production module imports with network forbidden. The API suite has 914 passing tests; frontend results and final build fingerprints are recorded in the evidence. Coverage percentage is not measured.

Hosted API/client deployment, host secret setup, actual image upload/readback, browser/device journeys, direct Storage/GraphQL/RPC authority, printer/provider behavior and release signoff remain unverified. The hosting target is still unspecified. Migration 032 remains installed and unchanged; this change performs no remote database or storage operation.

## Origin and development-entry clarification (16 October)

Hosted CORS no longer inherits localhost origins. With no explicit `CORS_ORIGINS`, only same-origin browser access works; separately hosted admin/workspace clients require exact configured HTTPS origins. Malformed, credentialed, wildcard, query-bearing and local hosted origins are rejected. Development retains the explicit local list.

The current workspace selects products by URL and verified entitlements. `VITE_APP_STARTUP` is a retired legacy hint with no runtime consumer; it was removed from the development supervisor and aliases. A variable placed in the API's private environment never controlled a Vite browser build. The root certificate `prod-ca-2021.crt` is still used by the guarded Supabase migration verifier as its supplied trust anchor; it is public trust material, not a private key. Do not delete it as an unused artifact or disable certificate verification.
