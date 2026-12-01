# Shared UI foundation

The existing orange/navy design tokens live in `theme.css`. Import `@hospitalityos/ui/theme.css` in app global styles. Product modules keep distinct workflows while sharing the brand.

`@hospitalityos/ui/authenticator` shares actor-bound Supabase TOTP orchestration between workspace and admin. It accepts the existing Auth client, an application enrollment name and an optional operation-lifecycle check. It creates no Auth client, stores no setup secret and authorizes no business action; server assurance checks remain mandatory. Enrollment is explicit, verified/other-app factors are retained, and errors are sanitized.
