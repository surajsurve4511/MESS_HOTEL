/** Static sample data for the all-features demo of the real product. Demo values are illustrative; they are not live data. */
export interface DemoFeature { title: string; detail: string; sample?: string }
export interface DemoProductSection {
  id: 'mess' | 'restaurant' | 'room_service';
  name: string;
  badge: string;
  subtitle: string;
  features: readonly DemoFeature[];
}
export const demoProductFeatures: readonly DemoProductSection[] = [
  {
    id: 'mess', name: 'MessMaster', badge: 'Fixed-period pilot — implemented',
    subtitle: 'Mess & hostel (Hostel A · Mess) — membership, attendance and manual collections.',
    features: [
      { title: 'Fixed-period contracts', detail: 'Two contract types are supported: fixed-period access (agreed dates and meal windows, frozen price) and prepaid meal packs. Contract snapshots are stored; editing a plan template affects new contracts, not already sold ones.', sample: 'Sample contract: Fixed-period access · 9 Jan – 15 Jan · meals 08:00–19:00 · price ₹3,000 — frozen at purchase.' },
      { title: 'Membership with opening balances', detail: 'Members have a stable internal ID, contract history and opening-balance source. Phone/name duplicates prompt review, not automatic merging. Staff-created members need not possess smartphones or email.' },
      { title: 'Skip and leave before cutoff', detail: 'Members or staff request skips/leave before cutoff with a visible result and an owner-approved reason (per the named policy). Timely skips reduce preparation count but do not automatically reduce the fee or extend the end date.' },
      { title: 'Meal sessions and kitchen sheets', detail: 'Publish sessions with capacity, menu and reservation cutoff in the location timezone; expected participation derives from valid contracts. At cutoff a versioned preparation list is frozen; the kitchen sheet reports diet/variant counts, forecast, prepared, served and waste separately.', sample: 'Session: Lunch window 12:30–15:00 · capacity 60 · menu rev 2 · cutoff 12:00. Expected 52, prepared 55, waste 3.' },
      { title: 'Redemption: one per session', detail: 'Redemption validates the member, location, window and contract in one transaction; two staff counters cannot redeem twice. A valid meal entitlement and physical attendance are distinct checks.', sample: 'Sample member: 1 redemptions/day · entitled 4 · attended 3 — no double consumption.' },
      { title: 'Late walk-ins and extras', detail: 'Late admissions and walk-ins follow visible availability rules; a non-member extra is a separate charge. Nothing is invented or auto-charged.', sample: 'Late walk-in (fixed plan): admitted under the operator cancellation/late-admission policy — sample: 1 person at 18:15.' },
      { title: 'Session close and no-shows', detail: 'No-shows are classified at close and posted once per credit consumption/release; manual corrections reverse the original event and cannot create duplicate credits.', sample: 'Close: 4 eligible, 0 no-shows. Pack member: 29 available, 1 consumed this session.' },
      { title: 'Statements and receipts', detail: 'Statements show fixed fees, pack purchases, extras, receipts, credit notes and remaining meal units. Partial collections allocate to specific bills; a paid bill cannot be “fixed” by deleting it.', sample: 'Statement: ₹3,000 due · ₹0 collected · ₹1,000 collected earlier (receipt sample · not bank-verified).' },
      { title: 'Renewal queue and overdue', detail: 'Renewal and overdue queues show responsible staff, aging and next action. Initial reminders may be manually shared; automated messaging is not assumed.', sample: 'Renewal: non-overlapping new contract pending ₹3,000 (next action: confirm terms).' },
      { title: 'Owner and kitchen reports', detail: 'Owner reports distinguish forecast, actual preparation, redemption, waste, receivables and cash received. Missing cost data is marked unknown — revenue minus incomplete costs is not labelled net profit.' },
      { title: 'Member self-service (verified)', detail: 'Members see only their own contract, meal actions, history and balance through verified access; staff can serve members without phones. Linking a login to a member requires verified ownership or an audited invitation.' },
    ],
  },
  {
    id: 'restaurant', name: 'DineMaster', badge: 'Restaurant & F&B — product preview',
    subtitle: 'Restaurant operations — tables, orders and kitchen path with staff settlement.',
    features: [
      { title: 'Tables, service hours and takeaway', detail: 'Configure tables, service hours, takeaway, menu channels and kitchen destinations. Staff order entry and the kitchen path are core.', sample: 'Sample table: 04 · dine-in · service 11:30–22:00 · kitchen: Chef Bar, Kitchen Display A.' },
      { title: 'Server-authoritative prices and menu', detail: 'Menu items include server-authoritative prices, variants, bounded modifier groups and owner-entered dietary/allergen information. Unknown allergen information is not represented as allergen-free; the browser cannot set the payable price.', sample: 'Sample item: Chai · ₹120 (veg) · no declared allergens shown until entered by staff.' },
      { title: 'Order lifecycle', detail: 'Orders move through submitted → accepted → preparing → ready → served/collected. Rejection/cancellation follow permitted branches with reasons; an order can be paid but not prepared.' },
      { title: 'Kitchen tickets', detail: 'Tickets identify the order, channel, table/pickup reference, quantities, modifiers and promised time; staff acceptance/preparation/readiness require assigned permissions. Reprints are marked; a failed printer must not show success.' },
      { title: 'Order changes after acceptance', detail: 'Adding or cancelling items after acceptance creates a versioned kitchen delta and a financial adjustment; preparation-stage cancellations require manager approval and explicit waste treatment.' },
      { title: 'Table sessions and split bills', detail: 'Dine-in sessions support multiple orders against one table bill with guarded table transfer and disclosed split-bill allocation; the sum of split allocations matches the issued total exactly.', sample: 'Table 04: 2 thalis, ₹400 + tax ₹16 = ₹416 split as ₹200/₹216.' },
      { title: 'Cashiers and tender accounting', detail: 'Cashiers record cash, manual external evidence and provider-confirmed receipts distinctly. Partial payments and change due are separate; discounts/voids/refunds carry per-role controls and recorded reasons.' },
      { title: 'Shifts and cash reconciliation', detail: 'Shifts record opening float, receipts by tender, expected closing cash and actual count with variance; prior-period corrections are adjustments, not silent edits of closed shifts.', sample: 'Shift 10:00–20:00 · opening float ₹2,000 · expected closing ₹9,880 · variance — investigate.' },
    ],
  },
  {
    id: 'room_service', name: 'StayServe', badge: 'Hotel room service — product preview',
    subtitle: 'Stay → service order → food folio — verified guest orders and service fulfilment.',
    features: [
      { title: 'Stay lifecycle', detail: 'Stay status: active → checkout_pending → checked_out. Reception creates/confirms stays with arrival, departure, room and minimum guest context; a room number typed by a guest alone is insufficient proof of occupancy.', sample: 'Sample stay: Stay A · Room 203 · arrival 21:00 · departure 03:00 · guest context: new guest.' },
      { title: 'Guest access (private, revocable)', detail: 'Guest access uses private, revocable stay-scoped capabilities. Link rotation invalidates prior access; a room QR may start verification but cannot itself reveal a live folio.' },
      { title: 'Guest menu and orders', detail: 'The guest menu shows actual service hours, current prices, available portions, disclosed charges and expected fulfilment information. Orders progress: accepted → preparing → ready → out_for_delivery → delivered; failures require reasons and an explicit financial outcome.', sample: 'Sample order: Breakfast tray ×1 · ₹250 · delivery Room 203 · 10:30. Status: delivered.' },
      { title: 'Service folio', detail: 'The folio separates item charges, adjustments, collections, refunds and the settlement mode. Standalone mode tracks only in-stay service charges — until a PMS connector is accepted, PMS posting is unavailable, not simulated.', sample: 'Folio: Breakfast tray ₹250 (paid by staff) · adjustments: — · collected ₹250.' },
      { title: 'Checkout guards', detail: 'Checkout rejects unresolved orders and unsettled service balances; in standalone mode settlement/refund completion is required first.' },
      { title: 'Room transfers and extensions', detail: 'Room transfers retain the stay identity and charge history while revoking old room-specific access; extensions revalidate capacity and notify fulfilment staff; historical delivery addresses remain snapshots.', sample: 'Move: Stay A Room 203 → Room 217 · charges unchanged, access updated.' },
    ],
  },
];
export const demoSharedFeatures: readonly DemoFeature[] = [
  { title: 'Shared kitchen and inventory', detail: 'One physical operation with explicit commercial ownership: stock, deductions and waste are tracked, and overdraw is denied.' },
  { title: 'Refunds and money primitives', detail: 'Refunds distinguish requested, approved and actually returned funds; receipts are immutable and exact-amount in paise; fees and credits are separate balances.' },
];
