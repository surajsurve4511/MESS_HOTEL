# Workspace, admin and marketing deployments

Updated 16 October 2026. This is a deployment recipe and configuration inventory; no hosted deployment or domain was verified. The workspace/API deployment remains described in [Vercel deployment](VERCEL_DEPLOYMENT.md).

Use three separate projects and origins. Vercel supports multiple projects connected to the same repository, each with its own root directory and settings: [monorepo documentation](https://vercel.com/docs/monorepos). The example domains below are placeholders, not configured domains.

| Project | Project root | Build | Output | Example origin |
| --- | --- | --- | --- | --- |
| Workspace + API | Repository root | `npm run build --workspace @hospitalityos/workspace` | `apps/workspace/dist` | `https://app.example.invalid` |
| Admin browser app | `apps/admin` | `npm run build` | `dist` | `https://admin.example.invalid` |
| Marketing website | `apps/website` | `npm run build` | `out` (Next static export) | `https://www.example.invalid` |

The root `vercel.json` selects the workspace and API only. It does not deploy all three apps. For the two app-root projects, enable inclusion of source files outside the root directory so shared workspace packages are available. See [Vercel's monorepo FAQ](https://vercel.com/docs/monorepos/monorepo-faq). Use Node 24 and install from the authoritative root lockfile with `npm ci --prefix ../.. --include=dev --ignore-scripts` when the working directory is the app root.

## Admin

The app-local `apps/admin/vercel.json` supplies the Vite build, output and SPA fallback for direct navigation to admin routes. The API function remains in the workspace project; this config does not host an API or proxy API traffic.

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the same project used by the workspace/API. Set `VITE_API_URL=https://app.example.invalid/api`, replacing the example with the actual workspace API origin. These are public build-time values; never set service-role credentials in this project. Start from `apps/admin/.env.example` for local configuration.

On the API project, include the exact admin origin in `CORS_ORIGINS`, alongside the workspace origin. The browser sends its Supabase bearer token to that API. Separate domains do not grant administrator privileges: the existing profile authorization and recent-MFA checks still apply.

Production admin builds default to `/api` when no URL is supplied. That default requires an actual same-origin API or proxy. For the separate static admin project described here, the explicit HTTPS URL is required; otherwise the SPA fallback would return HTML at API paths. Invalid HTTP, loopback, credentialed or query-bearing production API URLs are rejected instead of rewriting them to the public hostname.

## Marketing website

Select the Next.js framework and `apps/website` root. Its `next.config.ts` already specifies `output: "export"` and unoptimized images. The expected artifact is `out`; no production `next start` server is required for this static export. Preserve the exported directory routing; do not apply the admin SPA fallback to this site.

Set `NEXT_PUBLIC_APP_URL` to the actual HTTPS workspace origin for all product entry links; the current site uses the same authenticated workspace origin. Review the optional booking, Telegram and support-email settings in `apps/website/.env.example`. These values are embedded in the browser artifact and require a new build when changed. The website requires no Supabase service key, payment secret or guest signing secret.

The four legal pages now contain owner-authorized policies for SURVE COMPANY, Shivaji Nagar, Pune. See [policy sources and implementation limits](../business/PUBLIC_POLICIES.md). Their publication does not establish production readiness or qualified legal certification.

## Domains and verification

Assign each origin to its corresponding project and add the DNS records shown for that domain by the hosting provider. Configure production and preview environment scopes separately. Add only approved origins to API CORS and only the actual auth return paths to the Supabase redirect allowlist described in [workspace deployment](VERCEL_DEPLOYMENT.md).

Before treating any deployment as working, verify workspace login/confirmation/recovery, admin login and MFA, direct navigation to an admin route, authenticated API calls from both origins, marketing app links, and the website policy pages. Confirm that frontend artifacts contain no private credentials. Record actual browser and provider results separately from local unit/type checks. No real-device acceptance or live payment verification is claimed here.
