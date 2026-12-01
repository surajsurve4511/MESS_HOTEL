/** Approved 2026-10-07 release boundary; never mutates existing access or payment facts. */

/** Return non-secret checkout availability. Live sales require deliberate operator enablement. */
export function checkoutAvailability(product, env = process.env) {
    if (product !== 'mess') return { allowed: false, mode: 'disabled', reason: 'This product is a preview, not available for new paid subscriptions.' };
    if (!env.RAZORPAY_KEY_SECRET) return { allowed: false, mode: 'disabled', reason: 'Billing is not configured.' };
    if (/^rzp_test_[A-Za-z0-9]+$/.test(env.RAZORPAY_KEY_ID || '')) {
        return { allowed: true, mode: 'test', reason: 'Test checkout only. Not a real payment or paid-launch approval.' };
    }
    if (/^rzp_live_[A-Za-z0-9]+$/.test(env.RAZORPAY_KEY_ID || '') && env.MESS_PILOT_LIVE_CHECKOUT_ENABLED === 'true') {
        return { allowed: true, mode: 'live', reason: 'Fixed-period MessMaster pilot only. Confirm agreed scope and commercial terms before payment.' };
    }
    return { allowed: false, mode: 'disabled', reason: 'Live checkout is disabled pending pilot release acceptance.' };
}

/** Enforce the boundary before any provider request or checkout claim is made. */
export function requireCheckoutRelease(req, res, next) {
    const availability = checkoutAvailability(req.body.product);
    if (!availability.allowed) return res.status(409).json({ code: 'CHECKOUT_RELEASE_BLOCKED', error: availability.reason });
    return next();
}
