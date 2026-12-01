/** Retain deployment access, never application authentication, for guest checks. Codex, 2026-10-30. */
export function previewAccessCookies(cookies, origin) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.vercel.app')) return [];
  return cookies.filter(cookie => cookie.name === '_vercel_jwt'
    && cookie.domain.replace(/^\./, '') === url.hostname && cookie.secure);
}
