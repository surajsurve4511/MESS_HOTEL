/** Guest session startup and cross-instance signing regressions; no network. Codex, 2026-10-10. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SHARED_SECRET = 'synthetic-session-secret-for-isolated-tests-only';

/** Reload signing configuration to represent an independently started API instance. */
async function instance() {
    vi.resetModules();
    return import('../lib/session.js');
}

beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL', '');
    vi.stubEnv('JWT_SESSION_SECRET', SHARED_SECRET);
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.resetModules();
});

describe('guest session signing configuration', () => {
    it.each([undefined, '', ' \t\n ', 'short-secret', 'x'.repeat(31), ` ${'x'.repeat(31)} `])(
        'refuses an absent or insufficient production signing secret (%j)', async (secret) => {
            vi.stubEnv('JWT_SESSION_SECRET', secret);
            await expect(instance()).rejects.toThrow('JWT_SESSION_SECRET must contain at least 32 bytes');
        },
    );

    it('requires a stable secret on Vercel even outside production mode', async () => {
        vi.stubEnv('NODE_ENV', 'development');
        vi.stubEnv('VERCEL', '1');
        vi.stubEnv('JWT_SESSION_SECRET', undefined);
        await expect(instance()).rejects.toThrow('JWT_SESSION_SECRET must contain at least 32 bytes');
    });

    it('verifies a guest token on another instance using the configured key', async () => {
        const first = await instance();
        const token = first.signSessionToken('session-id', 'table-id', 'location-id');
        const second = await instance();
        expect(second.verifySessionToken(token)).toEqual({
            sessionId: 'session-id', tableId: 'table-id', messId: 'location-id',
        });
    });

    it('accepts the minimum configured key length and preserves its exact bytes', async () => {
        vi.stubEnv('JWT_SESSION_SECRET', ` ${'x'.repeat(32)} `);
        const first = await instance();
        const token = first.signSessionToken('session-id', 'table-id', 'location-id');
        vi.stubEnv('JWT_SESSION_SECRET', 'x'.repeat(32));
        const second = await instance();
        expect(() => second.verifySessionToken(token)).toThrow('SESSION_INVALID');
    });

    it('rejects tokens signed using a different configured key', async () => {
        const first = await instance();
        const token = first.signSessionToken('session-id', 'table-id', 'location-id');
        vi.stubEnv('JWT_SESSION_SECRET', 'another-synthetic-key-for-isolated-tests-only');
        const second = await instance();
        expect(() => second.verifySessionToken(token)).toThrow('SESSION_INVALID');
    });

    it.each(['development', 'test'])('keeps explicit ephemeral fallback in %s mode', async (mode) => {
        vi.stubEnv('NODE_ENV', mode);
        vi.stubEnv('JWT_SESSION_SECRET', undefined);
        const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const first = await instance();
        const token = first.signSessionToken('session-id', 'table-id', 'location-id');
        expect(first.verifySessionToken(token).sessionId).toBe('session-id');
        const second = await instance();
        expect(() => second.verifySessionToken(token)).toThrow('SESSION_INVALID');
        expect(warning).toHaveBeenCalledTimes(2);
    });
});

// Origin configuration is pure and requires no live browser or provider.
describe('hosted CORS configuration', () => {
    it('has no implicit cross-origin production clients', async () => {
        const { resolveCorsOrigins } = await import('../platform/security/corsOrigins.js');
        expect(resolveCorsOrigins(undefined, true)).toEqual([]);
        expect(resolveCorsOrigins('', false)).toContain('http://localhost:5173');
    });
    it('normalizes and deduplicates explicit hosted origins', async () => {
        const { resolveCorsOrigins } = await import('../platform/security/corsOrigins.js');
        expect(resolveCorsOrigins(' https://admin.test/,https://app.test,https://admin.test ', true))
            .toEqual(['https://admin.test', 'https://app.test']);
    });
    it.each(['http://app.test', 'https://localhost', 'https://127.0.0.2', 'https://test.localhost',
        'https://user:password@app.test', 'https://app.test/path', 'https://app.test?token=x', '*', 'null'])('rejects unsafe hosted origin %s', async origin => {
        const { resolveCorsOrigins } = await import('../platform/security/corsOrigins.js');
        expect(() => resolveCorsOrigins(origin, true)).toThrow();
    });
});

describe('local CORS configuration', () => {
    it('accepts configured loopback HTTP origins', async () => {
        const { resolveCorsOrigins } = await import('../platform/security/corsOrigins.js');
        expect(resolveCorsOrigins('http://127.0.0.1:5173', false)).toEqual(['http://127.0.0.1:5173']);
        expect(resolveCorsOrigins('http://localhost:5173, http://127.0.0.1:5173', false))
            .toEqual(['http://localhost:5173', 'http://127.0.0.1:5173']);
    });
    it('rejects non-loopback HTTP origins in local mode', async () => {
        const { resolveCorsOrigins } = await import('../platform/security/corsOrigins.js');
        expect(() => resolveCorsOrigins('http://app.test', false))
            .toThrow('Local development CORS_ORIGINS must use loopback HTTP origins');
    });
});

describe('explicit local API runtime', () => {
    const local = { MESS_LOCAL_APP: 'true', SUPABASE_URL: 'http://127.0.0.1:54321', FRONTEND_URL: 'http://127.0.0.1:5173' };
    it('accepts explicit local providers and leaves hosted defaults unchanged', async () => {
        const { resolveLocalApp } = await import('../platform/security/corsOrigins.js');
        expect(resolveLocalApp(local)).toBe(true);
        expect(resolveLocalApp({ NODE_ENV: 'production' })).toBe(false);
    });
    it('rejects a hosted provider or platform marker in local mode', async () => {
        const { resolveLocalApp } = await import('../platform/security/corsOrigins.js');
        expect(() => resolveLocalApp({ ...local, SUPABASE_URL: 'https://project.supabase.co' })).toThrow();
        expect(() => resolveLocalApp({ ...local, VERCEL: '1' })).toThrow();
        expect(() => resolveLocalApp({ ...local, FRONTEND_URL: 'http://0.0.0.0:5173' })).toThrow();
    });
});

describe('identity rate limiting', () => {
    it('context reads do not exhaust the credential budget; writes still do', async () => {
        const { default: express } = await import('express');
        const { default: request } = await import('supertest');
        const { default: rateLimit } = await import('express-rate-limit');
        const { isIdentityContextRead } = await import('../platform/security/identityRateLimit.js');
        const app = express();
        app.use(rateLimit({ windowMs: 60_000, limit: 2, skip: isIdentityContextRead }));
        app.use((_req, res) => res.sendStatus(200));
        for (let i = 0; i < 5; i++) {
            expect((await request(app).get('/me')).status).toBe(200);
            expect((await request(app).get('/business-setup')).status).toBe(200);
        }
        expect((await request(app).post('/forgot-password')).status).toBe(200);
        expect((await request(app).put('/change-password')).status).toBe(200);
        expect((await request(app).post('/forgot-password')).status).toBe(429);
        expect((await request(app).get('/me')).status).toBe(200);
    });
});
