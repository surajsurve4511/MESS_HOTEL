# Run HospitalityOS and create your first account

For prospect demonstrations, start with the [approved pilot scope and walkthrough](CLIENT_DEMO_AND_RELEASE.md). `npm run check:demo` runs bounded-memory source checks without launching browsers or connecting to the database; it is not production acceptance.

From `/home/suraj/Suraj/MY_OS/MESS`, run:

```sh
npm run dev
```

Open http://localhost:3000. The existing website now lists MessMaster, DineMaster and StayServe. Each links to the same product app and Supabase account system. The command supervises the website (3000), product app (5173), business-admin panel (5175), and API (3001). Ctrl+C stops all four. Busy ports are rejected rather than silently changing URLs or terminating another server.

For a fresh checkout, run `npm run setup` once. Configure private server values in `apps/api/.env` and public Vite values in `apps/workspace/.env` before starting. Root `npm run build` builds the customer workspace, admin and website; agree timing before running this heavier check on the laptop. The old local-Postgres authentication sources are archived. See the [repository decision](../architecture/decisions/0001-monorepo.md).

## First account

All existing users and application records were confirmed to be test data and deleted on 2026-10-02. Schema and security rules were retained. There are no default credentials, demo accounts or automatic super-admins.

1. Choose a product on the website and click Create account.
2. Enter your name, reachable email, initial product and matching unique passwords of 12–128 characters. Never send your password in chat.
3. Open the Supabase confirmation email, then sign in at http://localhost:5173/login. A new owner completes `/setup-business` with business name/ID, optional phone, billing contact and timezone; a taken ID can be corrected using the same account. See [resumable setup](RESUMABLE_ACCOUNT_SETUP.md). Context reads create no business records.
4. Business approval is separate from email confirmation. The platform operator signs in at http://localhost:5175, verifies a current authenticator code, filters Awaiting approval, and reviews Approve account with a recorded reason. See [admin MFA and access policy](PRIVILEGED_ADMIN_ACCESS.md). Normal clients must not receive `is_super_admin`. Platform-owner access is provisioned once for an explicitly selected confirmed Supabase account; subsequent client approvals happen in the admin panel, not the database editor.
5. Configure your first real location at http://localhost:5173/messes when setup is available. New pending owners may do this before approval; no sample locations are created. After approval, choose **Refresh business status** on the customer status page, then open the approved Products & billing link. Activate only the available fixed-period MessMaster pilot trial under its displayed terms. DineMaster and StayServe remain previews, not automatically available trials or paid releases. Follow the [location checks](LOCATION_FOUNDATION.md) for empty/error and selection behaviour.

## Email configuration and password reset

HUMAN REVIEW REQUIRED: Supabase Authentication → URL Configuration must allow `http://localhost:5173/login`, `http://localhost:5173/reset-password` and `http://localhost:5173/join`; set Site URL to `http://localhost:5173` for this local pilot. Use exact deployed HTTPS URLs in production. SMTP delivery and redirect allowlists cannot be configured with the available database credentials.

Click Forgot password on the login page, enter your email, and follow the emailed recovery link. Enter and confirm the new password; then sign in again. A valid account session is verified with Supabase `getUser`, including restored sessions when the recovery event happened before the page mounted. Missing, expired or rejected sessions cannot enable Save. Password updates remain restricted to the authenticated account by Supabase Auth. Table QR and room guest access tokens are ordering capabilities, not staff login accounts.

## Test safely

Check signup, confirmation, incorrect-password rejection, sign-in, logout, reset email delivery, password recovery and rejection of the old password. Confirm all three website product links work. Test staff invitation acceptance using a separate confirmed email. Legacy broad test suites and seed scripts are not safe to run against this shared project; follow the [testing guide](../testing/README.md). Earlier rollback results are historical records and require scoped verification before any new database operation.

The completed test-data reset is permanent unless restored from a separate database backup; this workflow did not create a backup containing old credentials. It refuses to reset when storage uploads exist, and never drops tables or uses cross-schema TRUNCATE CASCADE.
