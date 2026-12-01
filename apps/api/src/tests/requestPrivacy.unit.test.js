/** Request logging omits private query strings and concrete guest credentials. Codex, 2026-10-08. */
import { expect, it } from 'vitest';
import { requestLogPath } from '../platform/observability/requestPrivacy.js';
it.each(['/organizations', '/:id/approve', '/guest/:privateToken', '/me'])('logs only declared route template %s', path => {
    expect(requestLogPath({ route: { path }, url: '/private@example.invalid?access_token=synthetic-private',
        originalUrl: '/api/guest/synthetic-private', baseUrl: '/api/private@example.invalid' })).toBe(path);
});
it.each([undefined, /guest/, ['/one', '/two'], 'not-a-path', '/x\nprivate', '/x?private', '/x#private', '/'+ 'x'.repeat(201)])('unknown/malformed route %j reveals no raw request fallback', path => {
    expect(requestLogPath({ route: { path }, url: '/guest/private?search=private@example.invalid' })).toBe('UNMATCHED_ROUTE');
});
