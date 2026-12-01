/** Authenticator client orchestration, isolated SDK mocks; no browser or provider. Codex, 2026-10-08. */
import { beforeEach, expect, it, vi } from 'vitest';
const fixture = vi.hoisted(() => ({ listFactors: vi.fn(), enroll: vi.fn(), unenroll: vi.fn(), challengeAndVerify: vi.fn(), getUser: vi.fn() }));
vi.mock('../../../admin/src/lib/supabase.ts', () => ({ default: { auth: { mfa: fixture, getUser: fixture.getUser } } }));
import { enrollAuthenticator, existingAuthenticator, verifyAuthenticator } from '../../../admin/src/lib/mfa';
beforeEach(() => {
    vi.clearAllMocks(); fixture.listFactors.mockResolvedValue({ data: { totp: [], all: [] } });
    fixture.getUser.mockResolvedValue({ data: { user: { id: 'synthetic-actor', email_confirmed_at: '2026-10-08' } } });
    fixture.enroll.mockResolvedValue({ data: { id: 'synthetic-factor', totp: { qr_code: '<svg/>', secret: 'SYNTHETIC-SETUP-KEY' } } });
    fixture.unenroll.mockResolvedValue({ error: null }); fixture.challengeAndVerify.mockResolvedValue({ error: null });
});
it('reading factors never enrolls automatically', async () => {
    expect(await existingAuthenticator('synthetic-actor')).toBeNull(); expect(fixture.enroll).not.toHaveBeenCalled();
    fixture.listFactors.mockResolvedValue({ data: { totp: [{ id: 'verified-factor' }], all: [] } });
    expect(await existingAuthenticator('synthetic-actor')).toBe('verified-factor');
});
it('a verified authenticator is not deleted or replaced', async () => {
    fixture.listFactors.mockResolvedValue({ data: { totp: [{ id: 'verified-factor' }], all: [] } });
    await expect(enrollAuthenticator('synthetic-actor')).rejects.toThrow('already active'); expect(fixture.unenroll).not.toHaveBeenCalled(); expect(fixture.enroll).not.toHaveBeenCalled();
});
it('only this application’s unfinished enrollment can be replaced', async () => {
    fixture.listFactors.mockResolvedValue({ data: { totp: [], all: [
        { id: 'foreign', factor_type: 'totp', status: 'unverified', friendly_name: 'Another application' },
        { id: 'own', factor_type: 'totp', status: 'unverified', friendly_name: 'HospitalityOS platform' },
    ] } });
    expect(await enrollAuthenticator('synthetic-actor')).toEqual({ id: 'synthetic-factor', qrCode: '<svg/>', secret: 'SYNTHETIC-SETUP-KEY' });
    expect(fixture.unenroll).toHaveBeenCalledExactlyOnceWith({ factorId: 'own' });
    expect(fixture.enroll).toHaveBeenCalledWith({ factorType: 'totp', friendlyName: 'HospitalityOS platform' });
});
it.each(['', 'abc123', '12345', '1234567', ' 123456', '１２３４５６'])('invalid code %s is rejected before the provider', async code => {
    await expect(verifyAuthenticator('synthetic-actor', 'synthetic-factor', code)).rejects.toThrow('six-digit'); expect(fixture.challengeAndVerify).not.toHaveBeenCalled();
});
it('successful challenge is delegated to Supabase, never to a local role or password bypass', async () => {
    await verifyAuthenticator('synthetic-actor', 'synthetic-factor', '123456'); expect(fixture.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'synthetic-factor', code: '123456' });
});
it('provider errors never expose raw security diagnostics', async () => {
    fixture.listFactors.mockResolvedValue({ error: { message: 'private provider diagnostics' } });
    await expect(existingAuthenticator('synthetic-actor')).rejects.toThrow('Could not read'); await expect(enrollAuthenticator('synthetic-actor')).rejects.toThrow('Could not read');
    fixture.challengeAndVerify.mockResolvedValue({ error: { message: 'private provider diagnostics' } });
    await expect(verifyAuthenticator('synthetic-actor', 'synthetic-factor', '123456')).rejects.toThrow('could not be verified');
});
it('account switching during factor reads prevents subsequent enrollment in another context', async () => {
    fixture.getUser.mockResolvedValueOnce({ data: { user: { id: 'synthetic-actor', email_confirmed_at: '2026-10-08' } } })
        .mockResolvedValue({ data: { user: { id: 'another-actor', email_confirmed_at: '2026-10-08' } } });
    await expect(enrollAuthenticator('synthetic-actor')).rejects.toThrow('account changed');
    expect(fixture.enroll).not.toHaveBeenCalled(); expect(fixture.unenroll).not.toHaveBeenCalled();
});
it('a late factor-read response cannot populate a switched account', async () => {
    fixture.getUser.mockResolvedValueOnce({ data: { user: { id: 'synthetic-actor', email_confirmed_at: '2026-10-08' } } })
        .mockResolvedValue({ data: { user: { id: 'another-actor', email_confirmed_at: '2026-10-08' } } });
    await expect(existingAuthenticator('synthetic-actor')).rejects.toThrow('account changed');
});
