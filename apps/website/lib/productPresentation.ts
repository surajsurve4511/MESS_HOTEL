/** Reviewed demo scope, not subscription entitlements or a paid-launch certificate. */
export const productPresentation = [
  {
    id: 'mess', name: 'MessMaster', audience: 'Hostel, PG and mess operators',
    status: 'Guided demo · first launch focus', href: '/features',
    outcome: 'See who is covered for meals, what has been collected and what is still due.',
    workflows: ['Fixed-period membership terms and sequential renewals', 'Meal attendance with date-specific eligibility', 'Manual receipts, outstanding balances and owner fee credits'],
    limits: 'Meal packs, automatic reminders, receipt reversals and returned-money tracking are not included in this demo. A credit note is not a refund.',
  },
  {
    id: 'restaurant', name: 'DineMaster', audience: 'Dine-in restaurant operators',
    status: 'Product preview · not cleared for paid launch', href: '/dine',
    outcome: 'Explore separate table, order, menu and kitchen screens for restaurant service.',
    workflows: ['Restaurant-owned workspace and navigation', 'Table and order workflow preview', 'Kitchen queue and order-history screens'],
    limits: 'Unified transactional ordering, printer acceptance and payment reconciliation still need completion. Offline service and recipe costing are not promised.',
  },
  {
    id: 'room_service', name: 'StayServe', audience: 'Hotels with room-service operations',
    status: 'Product preview · not cleared for paid launch', href: '/stay',
    outcome: 'Explore room-service orders against rooms and stays, with separate food folios.',
    workflows: ['Rooms and active stays', 'Guest service-menu and order workflow preview', 'Delivery board and food-folio screens'],
    limits: 'Not a hotel PMS or booking engine. PMS integration, complete checkout reconciliation and operational acceptance are not included.',
  },
] as const;

export type PresentationProduct = typeof productPresentation[number];
