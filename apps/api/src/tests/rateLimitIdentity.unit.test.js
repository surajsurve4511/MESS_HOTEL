import { describe, it, expect } from 'vitest';
import { rateLimitIdentity } from '../platform/security/rateLimitIdentity.js';
describe('hosted rate limit identity', () => {
    const request = value => ({ headers: { 'x-forwarded-for': value }, socket: { remoteAddress: '127.0.0.1' } });
    it('uses the platform-overwritten client address on Vercel', () => {
        expect(rateLimitIdentity(request('203.0.113.5'), true)).toBe('203.0.113.5');
    });
    it('ignores spoofed headers outside Vercel and malformed proxy lists', () => {
        expect(rateLimitIdentity(request('203.0.113.5'), false)).toBe('127.0.0.1');
        expect(rateLimitIdentity(request('203.0.113.5, 198.51.100.4'), true)).toBe('127.0.0.1');
    });
    it('groups IPv6 subnet addresses to prevent address rotation bypass', () => {
        expect(rateLimitIdentity(request('2001:db8::1'), true)).toBe(rateLimitIdentity(request('2001:db8::2'), true));
    });
});
