/** Provision exact pilot subscription plans in Razorpay TEST mode only. Codex, 2026-10-02. */
import dotenv from 'dotenv';
import Razorpay from 'razorpay';
import { readFileSync } from 'node:fs';
dotenv.config({ path: new URL('../.env', import.meta.url), quiet: true });
const products = JSON.parse(readFileSync(new URL('../../../packages/product-catalogue/products.json', import.meta.url), 'utf8'));
if (!process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') || !process.env.RAZORPAY_KEY_SECRET) {
  throw new Error('Valid private Razorpay TEST credentials are required. Live keys are refused.');
}
if (!process.argv.includes('--confirm-test-plans')) throw new Error('Pass --confirm-test-plans to create or reuse six test subscription plans.');
const gateway = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
/** Find matching plans across pages so repeated setup does not blindly recreate plans. */
async function existingPlans() {
  const result = [];
  for (let skip = 0; skip < 10000; skip += 100) {
    const page = await gateway.plans.all({ count: 100, skip });
    result.push(...page.items);
    if (page.items.length < 100) return result;
  }
  throw new Error('Plan catalogue is too large for automatic setup. Review manually.');
}
try {
  const existing = await existingPlans();
  const configuration = {};
  for (const product of products) for (const plan of product.plans) {
    const name = `HospitalityOS ${product.name} ${plan.id}`;
    const match = existing.find(item => item.period === 'monthly' && item.interval === 1
      && item.item?.name === name && item.item?.amount === plan.monthlyPaise && item.item?.currency === 'INR');
    const remote = match || await gateway.plans.create({ period: 'monthly', interval: 1,
      item: { name, amount: plan.monthlyPaise, currency: 'INR' }, notes: { product_id: product.id, plan_id: plan.id } });
    configuration[`RAZORPAY_PLAN_${product.id.toUpperCase()}_${plan.id.toUpperCase()}`] = remote.id;
  }
  // Plan IDs are configuration identifiers, never API credentials or customer data.
  console.log(JSON.stringify(configuration));
} catch (error) {
  const code = error?.error?.error?.code || error?.error?.code || error?.code;
  console.error(JSON.stringify({ event: 'TEST_PLAN_SETUP_FAILED', httpStatus: error?.statusCode || error?.response?.status || null,
    code: typeof code === 'string' && /^[A-Z_]+$/.test(code) ? code : 'UNKNOWN' }));
  console.error('Test-plan setup failed. Check API connectivity and test-key permissions. No live payments were attempted.');
  process.exitCode = 1;
}
