# Product demos — HospitalityOS (MessMaster, DineMaster, StayServe)

These demos were recorded against the real product pages and assembled into
video. The client demo is the public, read-only walkthrough on the product
site (`/demo`); the marketing demo is a tour of the website pages.

## `client-demo.mp4` (~27 s)

Client walkthrough of the synthetic demo pages at `http://localhost:3000/demo`:

- **MessMaster** — Mess & hostel (Hostel A · Mess), 4 chapters:
  *Agree the membership → Understand partial payment → See funded service →
  Keep renewal separate* (current-period fee ₹3,000, receipts, funded vs due,
  renewal as a separate bill).
- **DineMaster** — Restaurant, 4 chapters:
  *Start with a table → See the order → Follow preparation → Review before
  settlement*.
- **StayServe** — Hotel room service, 4 chapters:
  *Begin with the stay → See the guest order → Follow delivery → Review the
  food folio*.

Each product shows the labelled synthetic board, metrics and the "why this
matters" lesson. Read-only: no real accounts, orders or payments.

## `marketing-demo.mp4` (~27 s)

Website marketing tour, visiting and scrolling through:
Home → Features → Pricing → Dine → Stay → About → Contact.

## `screenshots/` (26 PNGs)

Still captures of every tour state — the client demo chapters (MessMaster,
DineMaster, StayServe, chapters 1–4) and the marketing pages (home, features,
pricing, dine, stay, about, contact — top and scrolled states).

## How this was made (honest environment notes)

- Recorded with Chromium via Playwright (`/tmp/opencode/record-shots.mjs`,
  `/tmp/opencode/record-contact-scroll.mjs`) against the running Next.js dev
  server (`npm run dev --workspace @hospitalityos/website`, http://localhost:3000).
- Assembled with `/tmp/opencode/build-montages.py` using **ffmpeg**:
  title cards (`drawtext`) and crossfades between all shots (`xfade`
  transitions, fade=0.8 s, titles appear before each product section).
- The in-app browser windows run on the Wayland session, so they are not
  visible on the X11 screen, and Playwright's video recorder did not
  finalize recordings in this environment; the shot-based montage above is
  what was produced. The melt command line and general Kdenlive engine were
  available as `melt` (verified) — the montage itself was assembled with
  ffmpeg for reliable fades.

Demos are synthetic, clearly labelled walkthroughs. The real workspace
requires Supabase-backed authentication and is not part of these recordings.
