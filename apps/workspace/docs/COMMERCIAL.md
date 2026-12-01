# Commercial operations (solo founder)

MessMaster / DineMaster is set up for **manual billing** — no Razorpay required until you want self-serve checkout.

## Customer journey

1. **Marketing site** → Request access / Start trial → App register with **unique business ID**
2. Account stays **pending** until you approve in Super Admin
3. You approve → **6-month trial** (configurable)
4. After UPI/bank payment → **Record payment** → active paid period

## Unique business ID (`business_tag`)

- One tag per property (hotel, mess, restaurant)
- Format: `lowercase-with-hyphens`, 3–40 chars, e.g. `iit-delhi-hostel-mess`
- Blocks a second signup using the same property for another free trial
- Shown in Super Admin; share with customer for support lookup

## Database migration

Run on Supabase SQL editor:

```bash
# File: server/migrations/010_commercial_access.sql
```

Adds `business_tag`, `approval_status`, `saas_subscriptions` table.

## Super Admin

1. Set `is_super_admin = true` on your profile in Supabase
2. Log in → `/super-admin`

| Action | When |
|--------|------|
| **Approve trial** | New signup pending |
| **Record payment** | Customer paid via UPI/invoice |
| **Suspend** | Abuse or non-payment |

## Razorpay (optional later)

Create a free Razorpay account when you have steady paid customers. Until then, manual flow is normal for Indian B2B SaaS at your stage.

## Replace marketing screenshots

1. Run app locally, open `/dashboard`
2. Screenshot → `website/public/screenshots/dashboard.png`
3. Use `<Image src="/screenshots/dashboard.png" />` in `AppDashboardPreview.tsx`
