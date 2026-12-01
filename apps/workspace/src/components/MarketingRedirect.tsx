import { useEffect } from 'react';

/**
 * When VITE_MARKETING_URL is set, unauthenticated visitors on "/" go to the
 * Next.js marketing site instead of the in-app landing page.
 */
export default function MarketingRedirect() {
  useEffect(() => {
    const url = import.meta.env.VITE_MARKETING_URL?.replace(/\/$/, '');
    if (!url) return;
    const path = window.location.pathname;
    if (path === '/' || path === '') {
      window.location.replace(url);
    }
  }, []);

  return null;
}
