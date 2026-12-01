# HospitalityOS: an India pilot worth testing

**Historical research — superseded strategy.** The owner subsequently chose subscription products and deferred AR. Use the [HospitalityOS SRS](HOSPITALITYOS_SRS.md) for the proposed current business rules, product scope and acceptance criteria; the one-time-sale and AR-first recommendations below are retained only as history.

Research date: **1 October 2026**. This is an internal product recommendation, not a customer offer or a revenue forecast. HospitalityOS is Suraj's personal project; it is not associated with MCAD Solutions. The existing [commercial dossier](./HOSPITALITYOS_COMMERCIAL_DOSSIER.md) supplies the commercial constraints. No outreach or purchases were performed.

## Recommendation

Start with **owner-operated boutique hotels and resorts that have one restaurant and room service**, within a location Suraj can visit economically. A 15–60-room property is an initial qualification hypothesis, not a measured market segment. Sell a bounded food-service workflow: guests scan a QR menu, inspect dishes, place an order, and staff fulfil it through the kitchen screen. Add accurate AR previews for three to five signature dishes where the owner can explain a concrete benefit.

The buyer is the owner or general manager; the daily users are guests, kitchen staff, and the cashier. Interview the cashier as well as the buyer: an attractive demo is insufficient if settlement creates extra work. Prefer an operator whose current manual food-order process can be replaced without a required integration into another vendor's billing system.

This fits the repository's documented QR menu, POS, KDS, inventory and room-tab modules. A room tab is not a hotel property-management system: reservations, room allocation, channel management, housekeeping and hotel folio integration are separate capabilities. A room-service pilot must demonstrate the complete order-to-settlement workflow before promising it. The public ordering flow inspected during research uses pending payment orders and table labels; room billing must not be inferred from the existence of a separate tabs module.

The commercial proposition to test is: **“Own your menu-to-kitchen software, with an optional way for guests to preview signature dishes on their table.”** AR is an experiment in guest confidence and dish discovery. It is not evidence of higher sales, lower waste or willingness to pay.

## What the market evidence establishes

These are vendor-published offerings, not independently verified performance claims. Prices were read on the research date and may change.

| Official source | Observed offering or pricing | Consequence for this project |
| --- | --- | --- |
| [Petpooja pricing](https://www.petpooja.com/poss/pricing) | Lists billing, inventory, reporting and menu management, plus KDS and QR ordering add-ons. Offers monthly/annual billing and says localized pricing can vary. Reliable numeric prices were not exposed in the retrieved page text. | A broad POS feature checklist and QR menu alone are weak differentiation. Obtain a comparable current quote before claiming savings. |
| [Gofrugal restaurant POS](https://www.gofrugal.com/restaurant/restaurant-pos-software/) | Advertises a starting price of ₹500 per user per month; describes inventory, recipes, kitchen screens and aggregator integrations. Lists both cloud and on-premise options. | Low-cost and local-install alternatives already exist. The advertised entry price does not establish the cost of equivalent modules, support, hardware or taxes. |
| [Restroworks pricing](https://www.restroworks.com/pricing/) | Provides estimates based on software modules, terminals, scale and hardware; the reviewed page has no fixed public rupee tariff. | Avoid invented competitor prices and competing for chains before integration and operational reliability are established. |
| [Yanolja Cloud Solution pricing](https://yanoljacloudsolution.com/pricing), reached through eZee Absolute's pricing link | The default 1–5-room Essential selection displays US$80/month for PMS, channel manager, booking engine and payments; restaurant POS is listed at US$60/outlet/month. | This is a materially broader hotel product. These dollar figures are neither an Indian quote nor a direct price comparison with HospitalityOS. |

The inference is that a focused installation, useful handover and a distinctive guest experience may provide a route to first sales. These sources do **not** establish local demand for AR, a market size, paying customers, or a defensible competitive advantage. This repository's older “production-ready” label should not replace evidence from a real deployment.

## A small sellable scope

Include one property, one menu, one kitchen workflow, explicit staff payment recording, operator-approved sale prices, QR placement and an agreed source-code handover. Demonstrate menu updates, unavailable dishes, duplicate submissions, kitchen completion, settlement and recovery from a failed order. Include a fixed menu-import limit and one staff handover session so installation effort is measurable.

For the AR option, start with up to five operator-supplied and approved models. The operator must approve appearance, dimensions, serving size and permitted use. A stylized sample should be labelled a demonstration; it is not a scan of the actual food. New photography, photogrammetry, retopology and model production require separate scope and cost estimates after making one representative dish.

Keep reservations, OTA connections, live UPI confirmation, accounting integration, automatic WhatsApp messaging and AI forecasting outside the initial offer unless separately implemented and verified. Payment recording is not payment processing. A successful room-service pilot must also establish how staff confirm the room and guest before assigning charges.

## AR delivery constraints that affect the offer

- Google's [Scene Viewer documentation](https://developers.google.com/ar/develop/scene-viewer) requires a supported Android/ARCore device and current supporting Google services for AR. It supports fallback experiences and HTTPS-hosted GLB/glTF files; its recommended model-size limit is 10 MB. Use a smaller internal target where possible and measure loading on guests' actual phones.
- The [model-viewer AR documentation](https://modelviewer.dev/examples/augmentedreality/) describes WebXR, Android Scene Viewer and iOS Quick Look. WebXR requires HTTPS; embedded experiences need the spatial-tracking permission. Quick Look can use an explicit USDZ file or an automatically generated conversion, which still requires device testing.
- Native Scene Viewer and Quick Look do not carry the menu's HTML controls into their viewers. Keep ordering available on the menu after returning. Retain a photo and ordinary ordering path when AR cannot launch or the model fails.

Local operation and guest AR need separate deployment decisions. A guest cannot reach a laptop's `localhost`, and plain HTTP over hotel Wi-Fi does not satisfy WebXR's HTTPS requirement. Verify trusted HTTPS, guest-network access, model URLs and native viewer handoff on actual devices. Customer-owned hosting of public assets may be an option, but it brings hosting and maintenance costs. Do not promise universal phone support or fully offline AR.

## Pricing hypotheses to validate

Preserve the dossier's **one-time installation and source-code delivery**, with no mandatory subscription and no assumed ongoing involvement. Customer control of a local installation is not transfer of Suraj's intellectual property or unrestricted resale rights; use the agreed license. All amounts below are discussion hypotheses inside the dossier's ₹10,000–₹40,000 target range, not approved quotations.

| Experiment | Proposed price | Scope boundary |
| --- | --- | --- |
| One-property operational pilot | ₹10,000 once | One menu, a fixed installation, one training session and written acceptance criteria; decide any credit toward a larger package before quoting. |
| One-property operational handover | ₹25,000 once | Proven QR-to-kitchen workflow, source delivery, configuration and recovery handover with explicit item/staff limits. |
| Same package with AR setup | ₹35,000 once | Adds configuration and device validation of up to five customer-supplied, ready-to-use models. Bespoke 3D asset production is excluded. |

Hardware, travel, hosting, taxes where applicable, custom integrations and additional model creation must be explicitly addressed in any actual quote. Do not assume that the price above covers them. Optional paid training, asset refresh or a fixed maintenance task can be tested as separately purchased services; do not introduce an automatic recurring support obligation.

Measure contribution per installation: amount collected minus direct purchases, travel and delivery hours valued at Suraj's chosen hourly rate. For illustration only, ₹25,000 collected minus ₹3,000 direct costs minus 20 hours at an assumed ₹500/hour leaves ₹12,000 before overheads and taxes. At 40 delivery hours the same example leaves ₹2,000. Track real effort before setting a price; five sales are not evidence of profit if each needs unbounded custom work.

## Validation plan and decision gates

1. **Problem interviews:** after Suraj authorizes outreach, speak to 8–10 qualified operators in one reachable area. Ask them to show a recent ordering or settlement problem, their current bill for software, device/network setup, who maintains it, and what they would pay to change. Record evidence and refusals; do not count compliments as buying intent.
2. **Operational acceptance:** use a test property to prove server-authoritative sale prices, positive quantities, dish/property ownership, atomic order writes and stock deductions, and repeated-submission behavior. Confirm branch access boundaries, actual backup restoration, staff settlement and the installation handover. These are release gates, not claims that every item is already implemented.
3. **One bounded pilot:** agree scope, ownership, payment milestones, acceptance and the end of the installation engagement before taking payment. Aim for one completed workflow and at least 30 real orders to expose usability problems; that is a usability checkpoint, not a statistically powered revenue study.
4. **Separate AR experiment:** compare equivalent service periods or randomized eligible sessions with a photo-only experience versus optional AR. Track eligible visits, preview opens, load failures, AR launches, ordering completion, average order value and operator time spent updating assets. Do not infer causation by comparing people who voluntarily opened AR with everyone else. With limited traffic, report uncertainty and guest feedback instead of claiming an uplift.
5. **Commercial decision:** proceed with AR packaging only if an operator pays for its incremental value and the installation covers measured delivery effort. If guests use it but owners will not pay, retain it as an optional demonstration. If food-service buyers primarily want unavailable integrations, test the existing mess/canteen attendance-and-billing workflow as a separate offer before expanding into a full hotel suite.

Success for the first cycle is a paid, accepted installation with a manageable handover and documented customer feedback. Neither this research nor an AR implementation guarantees income.
