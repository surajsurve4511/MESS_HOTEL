/** Isolated checkout release tests: no credentials, provider requests or shared database. */
import { afterEach, describe, expect, it, vi } from 'vitest';
const provider = vi.hoisted(() => vi.fn());
vi.mock('razorpay', () => ({ default: provider }));
vi.mock('../platform/data/supabase.js', () => ({ default: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock('../platform/identity/auth.routes.js', () => ({ authenticateToken: (_req, _res, next) => next() }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { error: vi.fn() } }));
import router from '../platform/subscriptions/billing.routes.js';
import { checkoutAvailability, requireCheckoutRelease } from '../platform/subscriptions/releasePolicy.js';

const testEnv = { RAZORPAY_KEY_ID: 'rzp_test_synthetic', RAZORPAY_KEY_SECRET: 'synthetic-not-a-credential' };
const liveEnv = { ...testEnv, RAZORPAY_KEY_ID: 'rzp_live_synthetic' };
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe('approved fixed-period pilot boundary', () => {
    it('allows configured MessMaster test checkout with an explicit test label', () => {
        expect(checkoutAvailability('mess', testEnv)).toMatchObject({ allowed: true, mode: 'test' });
    });
    it.each(['restaurant', 'room_service', 'unknown', undefined])('refuses new sales for %s regardless of mode or live flag', product => {
        for (const env of [testEnv, liveEnv, { ...liveEnv, MESS_PILOT_LIVE_CHECKOUT_ENABLED: 'true' }]) {
            expect(checkoutAvailability(product, env)).toMatchObject({ allowed: false, mode: 'disabled' });
        }
    });
    it.each([undefined, '', 'false', 'TRUE', '1'])('does not silently enable live billing with flag %s', flag => {
        expect(checkoutAvailability('mess', { ...liveEnv, MESS_PILOT_LIVE_CHECKOUT_ENABLED: flag }).allowed).toBe(false);
    });
    it('requires deliberate operator enablement for live MessMaster checkout', () => {
        expect(checkoutAvailability('mess', { ...liveEnv, MESS_PILOT_LIVE_CHECKOUT_ENABLED: 'true' })).toMatchObject({ allowed: true, mode: 'live' });
    });
    it.each(['', 'rzp_live_', 'rzp_test_', 'arbitrary', 'rzp_test_invalid-key'])('fails closed for malformed provider key %s', key => {
        expect(checkoutAvailability('mess', { ...testEnv, RAZORPAY_KEY_ID: key }).allowed).toBe(false);
    });
    it('does not advertise checkout without a private provider secret', () => {
        expect(checkoutAvailability('mess', { RAZORPAY_KEY_ID: testEnv.RAZORPAY_KEY_ID }).allowed).toBe(false);
    });
    it('does not return private key material', () => {
        const response = JSON.stringify(checkoutAvailability('mess', testEnv));
        expect(response).not.toContain(testEnv.RAZORPAY_KEY_SECRET);
        expect(response).not.toContain(testEnv.RAZORPAY_KEY_ID);
    });
    it('places the guard after input validation and before the provider handler', () => {
        const handlers = router.stack.find(layer => layer.route?.path === '/subscriptions').route.stack.map(layer => layer.handle);
        expect(handlers.indexOf(requireCheckoutRelease)).toBe(handlers.length - 2);
    });
    it('blocks middleware execution with a stable conflict code and no provider activity', () => {
        const next = vi.fn();
        const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
        requireCheckoutRelease({ body: { product: 'restaurant' } }, res, next);
        expect(res.status).toHaveBeenCalledWith(409);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'CHECKOUT_RELEASE_BLOCKED' }));
        expect(next).not.toHaveBeenCalled(); expect(provider).not.toHaveBeenCalled();
    });
    it('allows existing cancellation, verification and webhook processing independent of new-sale gate', () => {
        for (const path of ['/cancel', '/verify', '/webhook']) {
            const route = router.stack.find(layer => layer.route?.path === path).route;
            expect(route.stack.map(layer => layer.handle)).not.toContain(requireCheckoutRelease);
        }
    });
});
