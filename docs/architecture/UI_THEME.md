# Shared UI theme

The original app's orange/navy palette is the reference, not the separate green/cream design previously added for product screens. Brand colours, font and core radii now live in `messmaster/shared/theme.css` and are imported by both the React app and the existing Next.js website.

New product catalogue, subscription, team, room-service, guest, invitation, account and approval screens use the original application colour variables. New private workspaces use the existing sidebar layout. Public marketing and registration retain dark brand surfaces; operational screens retain light surfaces. This is one brand with contextual surfaces, not a replacement of the existing dashboards or website.

Run the lightweight source contracts with `node --test scripts/theme.test.mjs`. These checks validate CSS syntax, shared token references and layout wiring; they do not measure visual quality or substitute for browser QA.

HUMAN REVIEW REQUIRED: manually open the website, `/products`, `/login`, `/forgot-password`, `/register`, `/join` and `/stay`, then the authenticated `/platform`, `/team`, `/room-service` and existing dashboards. Check desktop and narrow mobile widths, sidebar collapse, long names, keyboard focus, contrast and error states. No automated browsers or production builds were run for this change, at the user's request. Existing legacy page-specific styles may still need a later visual pass.
