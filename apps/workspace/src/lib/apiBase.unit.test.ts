/** API and printed QR deployment regressions. Codex, 2026-10-09. */
import { describe, expect, it } from 'vitest';
import { resolveApiBase, tableGuestUrl } from './apiBase';

describe('API deployment URLs', () => {
    it.each([undefined, '', '  ', '/api', '/api/'])('uses the hosted origin for %s', value => {
        expect(resolveApiBase(value, true)).toBe('/api');
    });
    it.each(['https://service.example.invalid', 'https://service.example.invalid/', 'https://service.example.invalid/api/'])('normalizes %s', value => {
        expect(resolveApiBase(value, true)).toBe('https://service.example.invalid/api');
    });
    it('retains an explicit reverse-proxy API path', () => {
        expect(resolveApiBase('https://service.example.invalid/gateway/api', true)).toBe('https://service.example.invalid/gateway/api');
    });
    it.each(['http://service.example.invalid/api', 'https://localhost/api', 'https://127.0.0.1/api', 'https://[::1]/api',
        'https://0.0.0.0/api', 'https://127.0.0.2/api', 'https://private.localhost/api', '//evil.example.invalid/api', 'https://user:password@example.invalid/api',
        'https://example.invalid/api?token=private', 'https://example.invalid/api#fragment', 'javascript:alert(1)',
        'https://example.invalid/not-the-api'])('rejects unsafe or ambiguous production config %s', value => {
        expect(() => resolveApiBase(value, true)).toThrow();
    });
    it('supports local and explicit LAN development', () => {
        expect(resolveApiBase(undefined, false)).toBe('http://localhost:3001/api');
        expect(resolveApiBase('http://localhost:3001/api', false, '192.168.1.15')).toBe('http://192.168.1.15:3001/api');
        expect(resolveApiBase('https://service.example.invalid/api', false, '192.168.1.15')).toBe('https://service.example.invalid/api');
    });
});

describe('table QR destination', () => {
    it('keeps the hosted HTTPS origin even if a private server address is present', () => {
        expect(tableGuestUrl('https://dine.example.invalid', true, '10.0.0.1', 'location', 'table'))
            .toBe('https://dine.example.invalid/q/location/table');
    });
    it('uses the LAN server address and frontend port only during development', () => {
        expect(tableGuestUrl('http://localhost:5173', false, '192.168.1.15', 'location', 'table'))
            .toBe('http://192.168.1.15:5173/q/location/table');
    });
    it('encodes path identities without query or fragment injection', () => {
        expect(tableGuestUrl('https://dine.example.invalid', true, '', 'a/b', 'c?x#y'))
            .toBe('https://dine.example.invalid/q/a%2Fb/c%3Fx%23y');
    });
});
