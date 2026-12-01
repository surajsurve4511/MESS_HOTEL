/** Pure subscription signature, mode, and price validation. Codex, 2026-10-01. */
import { createHmac, timingSafeEqual } from 'node:crypto';

/** Compare exactly 64 hexadecimal HMAC characters without timing leaks. */
export function validSignature(payload, signature, secret) {
    if (!secret || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
    return timingSafeEqual(createHmac('sha256', secret).update(payload).digest(), Buffer.from(signature, 'hex'));
}

/** Only an exact monthly INR plan is eligible for the configured catalogue tier. */
export function validProviderPlan(plan, amount) {
    return plan?.period === 'monthly' && plan.interval === 1 && plan.item?.currency === 'INR' && plan.item?.amount === amount;
}

/** Authorization payments and refunded captures must not grant paid entitlement. */
export function validCapturedPayment(payment, amount) {
    return payment?.status === 'captured' && payment.currency === 'INR' && payment.amount === amount && (payment.amount_refunded ?? 0) === 0;
}

/** Detect configured provider mode from key ID strictly. */
export function detectProviderMode(keyId) {
    if (typeof keyId !== 'string') return null;
    if (/^rzp_test_[A-Za-z0-9]+$/.test(keyId)) return 'test';
    if (/^rzp_live_[A-Za-z0-9]+$/.test(keyId)) return 'live';
    return null;
}

/** Validate invoice identity, subscription linkage, payment ID, and currency amount. */
export function validProviderInvoice(invoice, subscriptionId, paymentId, amount) {
    if (!invoice || typeof invoice !== 'object') return false;
    return (
        invoice.subscription_id === subscriptionId &&
        invoice.payment_id === paymentId &&
        invoice.currency === 'INR' &&
        invoice.amount === amount &&
        invoice.status === 'paid'
    );
}
