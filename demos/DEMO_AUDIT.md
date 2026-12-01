# HospitalityOS demonstration audit

Audited: 21 November 2026

## What can be shown confidently

- **MessMaster**: a supervised, fixed-period Mess/hostel pilot workflow. The
  public walkthrough accurately demonstrates membership terms, partial manual
  collections, dues and a separate renewal.
- **DineMaster and StayServe**: public product previews only. They must remain
  labelled as previews in sales conversations and collateral.
- The public walkthrough is deliberately synthetic and read-only. It does not
  create accounts, orders, payments, or a real business record.

## Do not claim in marketing

- Paid-production readiness or a universal three-product launch.
- Live payment, automated refund, AR, offline, printer, or integrations that
  have not passed their own operating acceptance.
- That the synthetic walk-through is a customer account or a live workflow.

## Technical evidence

- `npm run check:demo` completed its structure/documentation and demonstrated
  workflow checks during this audit.
- The current release branch contains validated unit, native database and
  deployment checks. The browser-delivered preview should still be rehearsed
  manually before a live client meeting.
- Kdenlive runtime doctor passed. Final demo exports were validated as H.264,
  1920x1080, 25fps, 26.6 seconds, with AAC compatibility audio.

## Deliverables

- `kdenlive/client-demo/artifacts/hospitalityos-client-demo-final.mp4`
- `kdenlive/marketing-demo/artifacts/hospitalityos-marketing-demo-final.mp4`
- Editable `.kdenlive` timelines in each matching `artifacts/` directory.

The client edit contains two intentional static screen holds, which the media
validator reports as freezes. The marketing edit has no freeze or black-frame
diagnostics. Neither video contains spoken narration or music.
