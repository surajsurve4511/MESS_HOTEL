/** Shared browser API destination rules. Codex, 2026-10-16. */
/** Resolve a public API base; production never sends credentials to HTTP or loopback hosts. */
export function resolveApiBase(configured, production, hostname = 'localhost') {
    const value = configured?.trim();
    if (!value) return production ? '/api' : `http://${hostname}:3001/api`;
    if (value === '/api' || value === '/api/') return '/api';
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
        throw new Error('Invalid API URL configuration');
    const local = url.hostname === 'localhost' || url.hostname.endsWith('.localhost') || /^127\./.test(url.hostname)
        || ['[::1]', '0.0.0.0'].includes(url.hostname);
    if (production && (url.protocol !== 'https:' || local)) throw new Error('Production API URL must use HTTPS or /api');
    if (!production && url.hostname === 'localhost' && hostname !== 'localhost') url.hostname = hostname;
    const path = url.pathname.replace(/\/+$/, '');
    if (path && !path.endsWith('/api')) throw new Error('API URL path must end with /api');
    return `${url.origin}${path || '/api'}`;
}
