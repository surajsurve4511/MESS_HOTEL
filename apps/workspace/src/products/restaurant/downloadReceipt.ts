/** Download an authenticated PDF as a file, not JSON. Codex, 2026-10-16. */
import { z } from 'zod';
import { API_BASE } from '../../lib/apiBase';

/** Save a verified binary response with a fixed filename; credentials never appear in URLs. */
async function download(path: string, mime: string, filename: string): Promise<void> {
    const token = localStorage.getItem('messmaster-token');
    if (!token) throw new Error('Sign in before downloading a receipt.');
    const response = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    if (response.status === 422) throw new Error('Use a Unicode-capable OS driver/PDF workflow for this document; the raw profile supports printable ASCII only.');
    if (!response.ok || response.headers.get('content-type')?.split(';')[0].trim() !== mime)
        throw new Error('The receipt could not be downloaded. Refresh the order and retry.');
    const file = await response.blob();
    if (!file.size || file.size > 5 * 1024 * 1024) throw new Error('The receipt file is empty or too large.');
    const url = URL.createObjectURL(file);
    try { const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click(); }
    finally { URL.revokeObjectURL(url); }
}
/** Download the existing authenticated PDF without parsing its binary body as JSON. */
export async function downloadRestaurantReceipt(id: string, number?: string): Promise<void> {
    z.uuid().parse(id);
    const name = number && /^[a-zA-Z0-9_-]{1,60}$/.test(number) ? number : id;
    return download(`/restaurant/orders/${id}/bill`, 'application/pdf', `HospitalityOS-${name}.pdf`);
}
/** Download a fixed printer profile for deliberate local submission, never automatic printing. */
export async function downloadThermalJob(id: string, kind: 'receipt' | 'kot'): Promise<void> {
    z.uuid().parse(id); z.enum(['receipt','kot']).parse(kind);
    return download(`/restaurant/orders/${id}/print/${kind}`, 'application/octet-stream', `${kind}-${id}.escpos`);
}
