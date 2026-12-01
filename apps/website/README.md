# HospitalityOS demonstration website

Next.js marketing site for **HospitalityOS** products. The approved first-pilot scope is fixed-period MessMaster; DineMaster and StayServe are previews. Existing orange/navy brand tokens are preserved. Public feature copy is centralized in `lib/productPresentation.ts`; it is not a runtime entitlement catalogue.

## Run locally

```bash
npm run dev --workspace @hospitalityos/website
```

Open [http://localhost:3000](http://localhost:3000).

## Connect to the app

The customer application's public configuration is in `apps/workspace/.env`; private API values are in `apps/api/.env`. Set the following customer-app public variable in `apps/workspace/.env`:

```env
VITE_MARKETING_URL=http://localhost:3000
```

In `apps/website/.env.local`:

```env
NEXT_PUBLIC_APP_URL=http://localhost:5173
NEXT_PUBLIC_SUPPORT_EMAIL=survecompany@gmail.com
```

Sign-in/account buttons point at the Vite app. The approved public email above is the default. Optional `NEXT_PUBLIC_CALCOM_URL` and `NEXT_PUBLIC_WHATSAPP_URL` must be HTTPS links without embedded credentials. No invented phone/booking fallback is used; invalid contact configuration is omitted. These values are public build-time configuration, never a place for private secrets.

The contact page opens real email/booking links; it does not claim to submit, store or send a lead. There is no embedded third-party iframe. Legal routes contain the 16 October owner-authorized policies for SURVE COMPANY. They describe actual scope without claiming compliance certification or automated retention/refunds. Earlier templates remain historical; sources and remaining deployment/review limits are in `docs/business/PUBLIC_POLICIES.md`.

## Pages

| Route | Purpose |
|-------|---------|
| `/` | MessMaster Pro landing |
| `/demo` | Interactive, explicitly synthetic/read-only product walkthrough; no login or business API calls |
| `/dine` | DineMaster Pro (restaurant/F&B) |
| `/stay` | StayServe room-service preview, not a full hotel PMS |
| `/pricing` | Plans |
| `/features` | Feature detail |
| `/contact` | Approved email and optional booking links; no fake form submission |
| `/about` | Company story |
| `/security` | Trust & security |
| `/privacy`, `/terms`, `/refund`, `/cookies` | Legal |

## Deploy

The walkthrough UI lives in `app/components/DemoWalkthrough.tsx`; English (India) copy, pure navigation and sample paise balances live in `lib/demoContent.ts`. Styles are scoped in `app/demo.css` and share the existing orange/navy tokens. Never connect these sample records to real mutations or label the illustrative boards as the live app. `scripts/website-demo.test.mjs` renders all product chapters in Node and checks boundaries; real keyboard, touch and visual acceptance is manual.

This app exports static output. Production deployment is not performed by `npm run dev`. Select hosting and set `NEXT_PUBLIC_APP_URL` to the actual HTTPS workspace origin at build time; missing or loopback/HTTP production origins fail validation instead of publishing localhost links. Credentials, query strings and subpaths are rejected. The localhost default is development-only. The root Vercel configuration does not deploy the marketing website or admin as separate apps. See [release gates](../../docs/operations/CLIENT_DEMO_AND_RELEASE.md) before publishing or charging clients. Run `npm run check:demo` from the repository root for sequential source checks; agree timing before a resource-intensive full build.
