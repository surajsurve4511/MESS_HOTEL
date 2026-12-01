/** Shared product definitions and existing access rules; Codex, 2026-10-02. */
import definitions from '../products.json' with { type: 'json' };

/** Current pilot catalogue. Prices and allowances require commercial validation. */
export const products = definitions;
/** Product identifiers accepted by current platform routes. */
export const productIds = products.map(product => product.id);

/**
 * Look up a product without changing the catalogue.
 * @param {string} id - Stable product identifier.
 * @returns {typeof products[number] | undefined} The definition, or undefined.
 * @example getProduct('mess')
 */
export function getProduct(id) {
  return products.find(product => product.id === id);
}

/**
 * Look up an existing plan for one product.
 * @param {string} product - Stable product identifier.
 * @param {string} plan - Stable plan identifier, such as starter or pro.
 * @returns {typeof products[number]['plans'][number] | undefined} Matching plan.
 * @example getPlan('room_service', 'starter')
 */
export function getPlan(product, plan) {
  return getProduct(product)?.plans.find(item => item.id === plan);
}

/**
 * Current persisted access-period shape.
 * @typedef {object} AccessPeriod
 * @property {string} status - Stored status; current permitted values are trial and active.
 * @property {string | null} current_period_end - ISO date for the exclusive expiry boundary.
 */

/**
 * Evaluate the current access-period rule shared by clients and API.
 * @param {AccessPeriod | null | undefined} subscription - Stored access period.
 * @param {number} [now=Date.now()] - UTC timestamp in milliseconds, injectable for tests.
 * @returns {boolean} Whether the current permitted status has an unexpired period.
 * @remarks This is an access rule, not proof of captured payment. The SRS grace/closeout policy remains a separate implementation task.
 * @example hasProductAccess({ status: 'active', current_period_end: '2026-11-01T00:00:00Z' }, Date.parse('2026-10-02T00:00:00Z'))
 */
export function hasProductAccess(subscription, now = Date.now()) {
  if (!subscription || !['trial', 'active'].includes(subscription.status)) return false;
  const end = Date.parse(subscription.current_period_end);
  return Number.isFinite(end) && end > now;
}
