/** Explicit CORS configuration; hosted APIs never inherit local development origins. Codex, 2026-10-16. */
const developmentOrigins = ['http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175', 'http://127.0.0.1:5173', 'http://127.0.0.1:5175'];

/** An explicit local runtime must not accidentally use a hosted provider or listener. */
export function resolveLocalApp(env) {
    if (env.MESS_LOCAL_APP !== 'true') return false;
    if (env.VERCEL) throw new Error('MESS_LOCAL_APP is not available on Vercel');
    for (const key of ['SUPABASE_URL', 'FRONTEND_URL']) {
        let url;
        try { url = new URL(env[key]); } catch { throw new Error(`${key} must be a loopback origin in local mode`); }
        if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.protocol !== 'http:' ||
            url.username || url.password || url.pathname !== '/' || url.search || url.hash)
            throw new Error(`${key} must be a loopback HTTP origin in local mode`);
    }
    return true;
}

/** Return exact configured origins, rejecting ambiguous paths, credentials and unsafe hosted URLs. */
export function resolveCorsOrigins(configured, hosted) {
    if (!configured?.trim()) return hosted ? [] : [...developmentOrigins];
    return [...new Set(configured.split(',').map(value => {
        const origin = value.trim();
        let parsed;
        try { parsed = new URL(origin); } catch { throw new Error('CORS_ORIGINS must contain exact HTTP(S) origins'); }
        if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/')
            throw new Error('CORS_ORIGINS must contain exact HTTP(S) origins');
        const local = parsed.hostname === 'localhost' || parsed.hostname.endsWith('.localhost') || /^127\./.test(parsed.hostname)
            || ['[::1]', '0.0.0.0'].includes(parsed.hostname);
        if (hosted && (parsed.protocol !== 'https:' || local)) throw new Error('Hosted CORS_ORIGINS require non-local HTTPS origins');
        if (!hosted && parsed.protocol === 'http:' && (!local || parsed.hostname === '0.0.0.0')) throw new Error('Local development CORS_ORIGINS must use loopback HTTP origins');
        return parsed.origin;
    }))];
}
