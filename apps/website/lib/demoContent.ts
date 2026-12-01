/** English (India) presentation copy and synthetic scenarios. Codex, 2026-10-07. */
export const demoCopy = {
  eyebrow: 'THE HOSPITALITYOS WALKTHROUGH', title: 'One working day. A clearer way to run it.',
  intro: 'Pick your business. Follow the story. See how each product addresses a different daily job.',
  sample: 'Illustrative sample data', disclosure: 'Read-only presentation. No real accounts, orders or payments. These sample screens explain workflows; they are not the live application.',
  productsLabel: 'Choose a product walkthrough', stepsLabel: 'Walkthrough chapters',
  previous: 'Previous', next: 'Next chapter', restart: 'Start again', step: 'Chapter',
  lesson: 'Why this matters', scope: 'Know the scope', contact: 'Discuss my business',
  realApp: 'Open the real workspace', demoLocation: 'DEMO ONLY', menu: 'Your daily workflow',
  liveAppNote: 'The real workspace uses your verified Supabase account and approved business. This tour does not grant access.',
  sampleBoard: 'Sample operational view', empty: 'Nothing has been recorded at this point in the story.',
  messMode: 'Fixed-period pilot walkthrough', previewMode: 'Product preview',
} as const;

export type DemoProduct = 'mess' | 'restaurant' | 'room_service';
export const demoProductIds: readonly DemoProduct[] = ['mess', 'restaurant', 'room_service'];
export interface DemoChapter { title: string; detail: string; lesson: string }
export interface DemoStory { name: string; short: string; audience: string; location: string; scope: string; chapters: readonly DemoChapter[] }

export const demoStories: Record<DemoProduct, DemoStory> = {
  mess: {
    name: 'MessMaster', short: 'Mess & hostel', audience: 'Membership → collections → meal eligibility', location: 'Hostel A · Mess',
    scope: 'Fixed-period pilot. No meal packs, automatic refunds or complete reservation/cutoff engine.',
    chapters: [
      { title: 'Agree the membership', detail: 'A sample member purchases a fixed service period for ₹3,000, covering lunch and dinner. The agreed fee and meal window belong to this contract.', lesson: 'Editing tomorrow’s plan price must not rewrite a member’s existing bill.' },
      { title: 'Understand partial payment', detail: 'The story now includes a ₹1,000 manual receipt. ₹2,000 remains due. Partial collection does not automatically fund the full period.', lesson: 'Show what is owed, what was received and whether service is funded as separate facts.' },
      { title: 'See funded service', detail: 'A second sample receipt of ₹2,000 completes the bill. The member is eligible for the agreed meals within the contract dates, unless cancelled.', lesson: 'Attendance depends on the applicable contract—not an old paid bill or a global active label.' },
      { title: 'Keep renewal separate', detail: 'The current contract stays intact. A later, non-overlapping period receives its own terms and its own ₹3,000 bill, still unpaid in this example.', lesson: 'Renew the same member without carrying old payment approval into a new period.' },
    ],
  },
  restaurant: {
    name: 'DineMaster', short: 'Restaurant', audience: 'Table → order → kitchen visibility', location: 'Garden Café · Dining',
    scope: 'Product preview only. Unified transactional ordering, printers, offline service and payment reconciliation are not cleared for paid launch.',
    chapters: [
      { title: 'Start with a table', detail: 'A sample party of two is seated at Table 04. Table service has a different workflow from a recurring mess membership.', lesson: 'Staff should start with the table and its order, not subscriber plans.' },
      { title: 'See the order', detail: 'The sample order contains two thalis. The order detail is visible next to its service context.', lesson: 'A clearly identified order helps the floor and kitchen discuss the same work.' },
      { title: 'Follow preparation', detail: 'In this illustrative chapter the kitchen ticket is preparing. This is a workflow preview, not a connected printer or live dispatch.', lesson: 'Show the current stage without claiming a printer acknowledgment or completed payment.' },
      { title: 'Review before settlement', detail: 'The sample ticket is ready for service. Its ₹400 bill is still uncollected; readiness is not payment.', lesson: 'Service progress and financial settlement need their own checks.' },
    ],
  },
  room_service: {
    name: 'StayServe', short: 'Hotel room service', audience: 'Stay → service order → food folio', location: 'Lake House · Room service',
    scope: 'Product preview only. Food-service folios, not accommodation accounting. PMS integration and complete checkout acceptance are not included.',
    chapters: [
      { title: 'Begin with the stay', detail: 'Room 203 belongs to a synthetic active stay. A room number alone is not a guest identity or permission to charge.', lesson: 'Keep food orders associated with the correct stay.' },
      { title: 'See the guest order', detail: 'The example guest orders one breakfast tray for ₹250. It is shown as a food-service order, not a room booking.', lesson: 'Separate hotel room-service work from front-office accommodation accounting.' },
      { title: 'Follow delivery', detail: 'The sample order is preparing for room delivery. The destination remains visible alongside the stay reference.', lesson: 'The team needs the destination and current state, not just a dish name.' },
      { title: 'Review the food folio', detail: 'The illustrative order has been delivered. ₹250 remains outstanding. No payment, checkout or PMS posting has occurred.', lesson: 'Delivered food does not mean a settled folio or a checked-out guest.' },
    ],
  },
};

export interface DemoState { product: DemoProduct; chapter: number }
export type DemoAction = { type: 'product'; product: DemoProduct } | { type: 'chapter'; chapter: number } | { type: 'next' | 'previous' | 'restart' };
export const initialDemoState: DemoState = { product: 'mess', chapter: 0 };

/** Resolve supported tab-navigation keys without intercepting Tab, Enter or other keys. */
export function demoTabTarget(product: DemoProduct, key: string): DemoProduct | null {
  const index = demoProductIds.indexOf(product); const count = demoProductIds.length;
  if (key === 'Home') return demoProductIds[0];
  if (key === 'End') return demoProductIds[count - 1];
  if (key === 'ArrowRight') return demoProductIds[(index + 1) % count];
  if (key === 'ArrowLeft') return demoProductIds[(index + count - 1) % count];
  return null;
}

/** Navigate bounded, transient chapters; there are no business writes or persistence. */
export function demoReducer(state: DemoState, action: DemoAction): DemoState {
  if (action.type === 'product') return { product: action.product, chapter: 0 };
  const requested = action.type === 'next' ? state.chapter + 1 : action.type === 'previous' ? state.chapter - 1 : action.type === 'chapter' ? action.chapter : 0;
  const chapter = Number.isInteger(requested) ? Math.max(0, Math.min(requested, demoStories[state.product].chapters.length - 1)) : 0;
  return { ...state, chapter };
}

export interface DemoMetric { label: string; value: string; note: string }
export interface DemoRow { title: string; detail: string; status: string }
export interface DemoView { title: string; subtitle: string; metrics: DemoMetric[]; rows: DemoRow[] }
const money = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(paise / 100);

/** Exact synthetic current-period balances; a later bill never changes the original receipt. */
export function messDemoAmounts(chapter: number) {
  const billedPaise = 300000;
  const paidPaise = chapter >= 2 ? billedPaise : chapter === 1 ? 100000 : 0;
  return { billedPaise, paidPaise, duePaise: billedPaise - paidPaise, renewalDuePaise: chapter >= 3 ? billedPaise : 0 };
}

/** Build a synthetic fixed-period view; labels distinguish current and renewal debt. */
function messView(chapter: number): DemoView {
  const amounts = messDemoAmounts(chapter);
  return { title: 'Membership & dues', subtitle: 'Sample Member A · Fixed period · Lunch + dinner', metrics: [
    { label: 'Current-period fee', value: money(amounts.billedPaise), note: 'Frozen contract terms' },
    { label: 'Current-period collected', value: money(amounts.paidPaise), note: 'Manual receipt examples' },
    { label: 'Current-period due', value: money(amounts.duePaise), note: 'Not a future-period balance' },
  ], rows: [
    { title: 'Current fixed-period contract', detail: 'Agreed dates and meals remain unchanged', status: chapter >= 2 ? 'Funded' : 'Awaiting full collection' },
    { title: 'Lunch + dinner eligibility', detail: 'Within agreed dates; no cancellation in this example', status: chapter >= 2 ? 'Eligible' : 'Not yet funded' },
    ...(chapter >= 1 ? [{ title: 'Sample receipt · 01', detail: 'Manually recorded · not bank verified', status: money(100000) }] : []),
    ...(chapter >= 2 ? [{ title: 'Sample receipt · 02', detail: 'Completes this period only', status: money(200000) }] : []),
    ...(chapter >= 3 ? [{ title: 'Later renewal · separate bill', detail: 'Same member, non-overlapping period; not funded', status: `${money(amounts.renewalDuePaise)} due` }] : []),
  ] };
}

/** Return an illustrative restaurant or stay board without implying real provider activity. */
function serviceView(product: 'restaurant' | 'room_service', chapter: number): DemoView {
  const restaurant = product === 'restaurant'; const fee = restaurant ? 40000 : 25000;
  const statuses = restaurant ? ['No order yet', 'Order received', 'Preparing', 'Ready for service'] : ['No order yet', 'Order received', 'Preparing', 'Delivered'];
  return { title: restaurant ? 'Table & kitchen' : 'Stay & food folio', subtitle: restaurant ? 'Table 04 · Two covers' : 'Room 203 · Sample Stay A', metrics: [
    { label: restaurant ? 'Table' : 'Room', value: restaurant ? '04' : '203', note: 'Synthetic service context' },
    { label: 'Order value', value: money(chapter > 0 ? fee : 0), note: 'Illustrative order, not revenue' },
    { label: 'Collected', value: money(0), note: 'No payment in this story' },
  ], rows: chapter === 0 ? [] : [
    { title: restaurant ? 'Sample order · Two thalis' : 'Sample order · Breakfast tray', detail: restaurant ? '2 × ₹200 · Table 04' : '1 × ₹250 · Sample Stay A', status: statuses[chapter] },
    { title: restaurant ? 'Uncollected bill' : 'Outstanding food folio', detail: restaurant ? 'Kitchen state is not settlement' : 'No room tariff or PMS posting', status: `${money(fee)} due` },
  ] };
}

/** Select a read-only presentation. Callers supply only reducer-controlled state. */
export function demoView(state: DemoState): DemoView {
  return state.product === 'mess' ? messView(state.chapter) : serviceView(state.product, state.chapter);
}
