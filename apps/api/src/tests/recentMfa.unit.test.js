/** Privileged authentication evidence is signature-verified and actor-bound. Codex, 2026-10-08. */
import { beforeEach, expect, it, vi } from 'vitest';
const fixture = vi.hoisted(() => ({ getClaims: vi.fn(), warn: vi.fn() }));
vi.mock('../platform/data/supabase.js', () => ({ default: { auth: { getClaims: fixture.getClaims } } }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { warn: fixture.warn } }));
import { recentMfaTimestamp, requireRecentMfa, privilegedMfaSeconds } from '../platform/security/recentMfa.js';
const actor = '10000000-0000-4000-8000-000000000002';
const now = 2000000000;
const claims = { sub: actor, aal: 'aal2', amr: [{ method: 'password', timestamp: now }, { method: 'totp', timestamp: now - 100 }] };
function context() {
    return { req: { headers: { authorization: 'Bearer synthetic-session' }, user: { id: actor }, identity: { id: actor, factors: [{ status: 'verified' }] } },
        res: { statusCode: 200, set: vi.fn(), status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } }, next: vi.fn() };
}
beforeEach(() => vi.clearAllMocks());
it('accepts only recent signed MFA, not a recent password or oauth', () => {
    expect(recentMfaTimestamp(claims, actor, now)).toBe(now - 100);
    expect(recentMfaTimestamp({ ...claims, amr: [{ method: 'password', timestamp: now }, { method: 'oauth', timestamp: now }] }, actor, now)).toBeNull();
});
it.each([null, { ...claims, sub: 'foreign' }, { ...claims, aal: 'aal1' }, { ...claims, amr: null },
    { ...claims, amr: [{ method: 'totp', timestamp: now - 3600 }] }, { ...claims, amr: [{ method: 'totp', timestamp: now + 1 }] },
    { ...claims, amr: [{ method: 'totp', timestamp: String(now) }] }])('rejects malformed, expired, future or wrong-actor evidence: %j', value => {
    expect(recentMfaTimestamp(value, actor, now)).toBeNull();
});
it('passes the exact credential to Supabase claim verification and emits a bounded security window', async () => {
    const at = Math.floor(Date.now() / 1000) - 10;
    fixture.getClaims.mockResolvedValue({ data: { claims: { ...claims, amr: [{ method: 'mfa/totp', timestamp: at }] } } });
    const { req, res, next } = context(); await requireRecentMfa(req, res, next);
    expect(fixture.getClaims).toHaveBeenCalledWith('synthetic-session'); expect(next).toHaveBeenCalledOnce();
    expect(req.privilegedAuth.expiresAt).toBe(new Date((at + 3600) * 1000).toISOString());
});
it('changed identity and malformed bearer never reach claim verification', async () => {
    for (const changed of [{ identity: { id: 'foreign' } }, { headers: { authorization: 'Bearer a,b' } }]) {
        const { req, res, next } = context(); Object.assign(req, changed); await requireRecentMfa(req, res, next);
        expect(res.statusCode).toBe(401); expect(next).not.toHaveBeenCalled();
    }
    expect(fixture.getClaims).not.toHaveBeenCalled();
});
it('removing or leaving all factors unverified revokes privileged access', async () => {
    const { req, res, next } = context(); req.identity.factors = [{ status: 'unverified' }]; await requireRecentMfa(req, res, next);
    expect(res.statusCode).toBe(403); expect(fixture.getClaims).not.toHaveBeenCalled(); expect(next).not.toHaveBeenCalled();
});
it.each([500, 429, undefined])('provider failure %j fails closed without private diagnostics', async status => {
    fixture.getClaims.mockResolvedValue({ error: { status, message: 'private credential diagnostics' } });
    const { req, res, next } = context(); await requireRecentMfa(req, res, next);
    expect(res.statusCode).toBe(503); expect(next).not.toHaveBeenCalled(); expect(JSON.stringify(res.body)).not.toContain('private');
});
it('bad signature and thrown transport error cannot authorize an action', async () => {
    fixture.getClaims.mockResolvedValueOnce({ error: { status: 401 } }).mockRejectedValueOnce(new Error('private transport'));
    for (const status of [401, 503]) { const { req, res, next } = context(); await requireRecentMfa(req, res, next); expect(res.statusCode).toBe(status); expect(next).not.toHaveBeenCalled(); }
});

it('bounds operator MFA duration to whole minutes from 15 to 60', () => {
    expect(privilegedMfaSeconds('15')).toBe(900);
    expect(privilegedMfaSeconds('60')).toBe(3600);
    for (const value of ['', '0', '14', '61', 'Infinity', '30.5', ' 60', 'abc']) {
        expect(() => privilegedMfaSeconds(value)).toThrow('PRIVILEGED_MFA_MINUTES');
    }
});
it('accepts verification older than fifteen minutes within the one-hour window', () => {
    expect(recentMfaTimestamp({ ...claims, amr: [{ method: 'totp', timestamp: now - 1800 }] }, actor, now)).toBe(now - 1800);
});

it('accepts only bounded whole-minute owner status windows', async () => {
    const { ownerSecurityStatusSchema } = await import('@hospitalityos/contracts/owner-security');
    const verifiedAt = new Date(now * 1000).toISOString();
    for (const [seconds, valid] of [[900,true],[1800,true],[3600,true],[899,false],[3601,false],[901,false],[-60,false]]) {
        expect(ownerSecurityStatusSchema.safeParse({ actorId: actor, organizationId: actor, verifiedAt,
            expiresAt: new Date((now + seconds) * 1000).toISOString() }).success).toBe(valid);
    }
});
