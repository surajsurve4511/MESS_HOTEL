# Workspace and API deployment

Codex, updated 14 October 2026. The owner selected the GitLab → Vercel workflow: changes are reviewed and pushed to GitLab, then Vercel builds the committed source. A Vercel connection to this chat is optional. Migration 033 is installed and independently verified; see [installation evidence](../testing/billing-order-installation.evidence.json). The 13 October [deployment preparation](../testing/vercel-deployment-preparation.evidence.json) records the local upload checks, build, packaging and connection state at that time; its pending connector is not a prerequisite for Git deployment. No hosted deployment has been verified and paid production remains **not certified**.

## Import the GitLab project once

First commit and push the prepared application directories, shared packages, lockfile and deployment configuration on a feature branch. Vercel can only build files present in the selected GitLab commit; local changes and untracked files are not included.

In Vercel, import the existing GitLab repository `surajsurve4511/mess` into the intended account/team, or reuse the corresponding Vercel project if one already exists. Configure the following root project settings from [vercel.json](../../vercel.json):

| Setting | Value |
| --- | --- |
| Root directory | `.` |
| Framework preset | Vite |
| Node.js version | `24.x`; local pin `24.15.0` in `.nvmrc`, CI image `node:24-bookworm` |
| Install command | `npm ci --include=dev --ignore-scripts` |
| Build command | `npm run build --workspace @hospitalityos/workspace` |
| Output directory | `apps/workspace/dist` |
| Production branch | `main` |

Keep `--include=dev` in the install command: `NODE_ENV=production` otherwise makes npm omit TypeScript and Vite, which are needed to build the workspace. The API runtime can still use production mode.

The root [API entry point](../../api/index.js) exports Express, `/api/*` reaches that function, and application routes fall back to `index.html`. Keep the project root at `.`; the workspace subdirectory alone omits the root API and shared packages. The marketing website and platform-admin app have separate release scopes. Vercel documents support for [Vite with API functions](https://vercel.com/docs/frameworks/frontend/vite) and [Express](https://vercel.com/docs/frameworks/backend/express).

Record the selected Vercel project/team, production branch and assigned HTTPS URL after import. First verify the prepared feature branch as a preview. An initial import may also attempt a build of `main`; a green import build does not certify the intended application revision or authorize paid release. No domain purchase or paid-plan change is required by this workflow.

## Branch, review and deployment flow

1. Implement each change on a feature branch and run the applicable local checks.
2. Commit and push that branch to GitLab. Open a merge request targeting `main` using the repository's merge request template.
3. Check the GitLab pipeline and Vercel preview for the same commit. Inspect the deployed application and record the preview URL and manual results in the merge request.
4. Merge to `main` only after the checks and scoped release review pass. Vercel builds that production-branch commit; verify its resulting deployment and API before treating it as released.

Vercel's native GitLab integration starts builds from pushes and supplies merge-request previews. Pushes or merges to the configured production branch update the production deployment. See [Vercel for GitLab](https://vercel.com/docs/git/vercel-for-gitlab). These automatic builds do **not** inherently wait for the GitLab CI pipeline. Protect `main` in GitLab, restrict direct pushes, and require successful pipelines before merge. Review any host-side deployment controls separately; adding a CI file does not configure those remote settings.

Database migrations remain a separate, explicitly scoped operation. Neither a Git push, the frontend build nor application startup installs SQL. Preserve installed migration files and verify the target database is compatible before merging code that requires a new migration. Migration 033 is already installed on the recorded project; do not reapply it merely because this is the first Git-driven application deployment.

## Source and environment

[.gitignore](../../.gitignore) excludes private environment files and local/generated artifacts from new commits; it does not remove already tracked files. Review the staged files before every push. [.vercelignore](../../.vercelignore) additionally restricts deployment upload inputs to app/package sources, the API entry point, workspace manifests and routing configuration. Only the public workspace `.env.production` is included from environment files. These [deployment file exclusions](https://vercel.com/docs/deployments/vercel-ignore) do not replace keeping secrets out of GitLab.

A Supabase service-role credential was found in a historical tracked helper. Removing it from current source does not invalidate the copy in Git history. Revoke or rotate that exposed credential through Supabase before configuring the deployment, update authorized consumers privately, and verify that the old credential no longer works. A historically committed Razorpay test-key CSV also requires credential review and revocation if its keys remain valid. These findings remain operational prerequisites until recorded as complete; do not copy historical credential values into Vercel.

Set these values once through the Vercel project's environment settings before deployment, selecting the intended Preview and Production scopes. Subsequent source pushes reuse those settings; changed environment values apply to a new deployment. [Environment variable scopes](https://vercel.com/docs/environment-variables) can also be limited to a specific preview branch.

| Scope | Configuration |
| --- | --- |
| API runtime | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, stable `JWT_SESSION_SECRET`, `NODE_ENV=production` |
| Public workspace build | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL=/api` |
| Public origin | `FRONTEND_URL` and `CORS_ORIGINS` bound to the verified application origin; explicit additional origins only when needed |

Within each deployment, use the same Supabase project for API and browser settings. Supply preview credentials for the database approved for testing; a preview URL does not isolate data when it points at the same database as production. Set `FRONTEND_URL` and `CORS_ORIGINS` to the actual HTTPS origin for the tested environment, with branch-specific values where needed. Never put the service key or signing secret in a `VITE_` variable or source file. Preserve any existing signing secret so current guest capabilities remain valid. See [startup requirements](API_STARTUP_AND_IMAGES.md). Payment-provider configuration and callbacks require their existing scoped acceptance; application hosting does not authorize live charges.

Configure Supabase Auth's **URL Configuration** separately from the API origin settings. Set its Site URL to the intended application URL for that Supabase project. Add these exact redirect URLs for each approved production or preview origin, replacing `<origin>` with its full HTTPS origin:

| Auth journey | Allowed redirect URL |
| --- | --- |
| Account registration and confirmation resend | `<origin>/login` |
| Staff signup | `<origin>/join` |
| Password recovery | `<origin>/reset-password` |

These paths match the workspace's current auth calls. For a shared Supabase project, retain the production Site URL and add only the approved preview redirects; do not replace the production default for each preview. Verify confirmation and recovery email delivery and that their links return to the intended deployment. CORS values do not configure this allowlist. See [Supabase redirect URL configuration](https://supabase.com/docs/guides/auth/redirect-urls).

Vercel documents a [4.5 MB function payload ceiling](https://vercel.com/docs/functions/limitations). Its upload profile therefore uses a conservative 4 MiB raw-image limit in both browser and API. Both derive the profile from the platform's `VERCEL` marker: the Vite configuration embeds it at build time, and the API reads it at startup. Standalone hosting retains 5 MiB and the storage bucket's existing 5 MiB policy is unchanged. Legacy base64 requests remain bounded by the application's 1 MiB JSON parser. When preparing a local build for Vercel, build with `VERCEL=1`; prefer source deployment so the platform supplies the same marker to build and runtime.

## Verification before release

Create a preview first and inspect build/function logs without exposing secrets. Verify deep links, same-origin `/api/health`, authentication, no-store responses and the API/client revision together. A basic health response confirms connectivity, not order or financial correctness. Use explicitly scoped test identities for staff retry/cancel races, legacy invoice retries, image upload, and payment/receipt journeys; do not manufacture transactions in existing customer accounts.

Record the actual preview URL, build ID, source fingerprint, environment scopes and manual outcomes before promotion. Browser/device/printer, recovery and financial/release signoff remain open under [release gates](../implementation/RELEASE_GATES.md). If deployment fails, preserve installed migrations 032/033 and diagnose the application build/configuration. Never restore the old non-atomic write paths or modify an installed SQL file.

For an application rollback, choose a previously verified commit that remains compatible with the installed schema, revert the application change on a branch, and repeat review and deployment. Returning to older application code does not roll back database changes.
