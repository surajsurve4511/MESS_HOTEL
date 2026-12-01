/** Public contact validation; never substitutes an invented business identity. */

/** Accept a single mailbox, excluding query/header injection and placeholder domains. */
export function publicEmail(value: string | undefined): string {
  const email = value?.trim() ?? '';
  return /^[a-z\d.!#$%&'*+/=^_`{|}~-]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(email)
    && !/(?:^|[.@])example\.(?:com|org|net)$/i.test(email) ? email : '';
}

/** Accept only HTTPS contact links without embedded credentials. */
export function publicHttpsUrl(value: string | undefined): string {
  if (!value?.trim()) return '';
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

/** Reject publish-time workspace links that would send clients to their own localhost. */
export function publicAppUrl(value: string | undefined, production: boolean): string {
  const candidate = value?.trim() || (production ? '' : 'http://localhost:5173');
  let url: URL;
  try { url = new URL(candidate); } catch { throw new Error('Configure NEXT_PUBLIC_APP_URL with the workspace origin.'); }
  const local = url.hostname === 'localhost' || url.hostname.endsWith('.localhost')
    || /^127\./.test(url.hostname) || ['[::1]', '0.0.0.0'].includes(url.hostname);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
    || url.search || url.hash || url.pathname !== '/' || (production && (url.protocol !== 'https:' || local))) {
    throw new Error('NEXT_PUBLIC_APP_URL must be an origin; production requires non-local HTTPS.');
  }
  return url.origin;
}
