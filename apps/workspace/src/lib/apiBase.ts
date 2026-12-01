/** Workspace API roots and public QR links. Codex, 2026-10-16. */
import { resolveApiBase } from '@hospitalityos/contracts/deployment';
export { resolveApiBase } from '@hospitalityos/contracts/deployment';

export const API_BASE = resolveApiBase(import.meta.env.VITE_API_URL, import.meta.env.PROD,
    typeof window === 'undefined' ? 'localhost' : window.location.hostname);
export const API_HOST = API_BASE.slice(0, -4);

/** Production QR links retain the public HTTPS origin; LAN IP substitution is development-only. */
export function tableGuestUrl(origin: string, production: boolean, serverIp: string, messId: string, tableId: string): string {
    const url = new URL(origin);
    if (!production && serverIp) url.hostname = serverIp;
    url.pathname = `/q/${encodeURIComponent(messId)}/${encodeURIComponent(tableId)}`;
    url.search = '';
    url.hash = '';
    return url.href;
}
