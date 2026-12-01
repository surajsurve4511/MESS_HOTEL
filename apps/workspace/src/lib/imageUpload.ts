/** Raw image transport matching the authorized upload API. Codex, 2026-10-10. */
import { API_BASE } from './apiBase';
import { imageUploadLimits } from '@hospitalityos/contracts/image-upload-limits';
export const IMAGE_UPLOAD_LIMIT = imageUploadLimits(import.meta.env.VITE_HOST_VERCEL === '1');
const types = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

/** Upload one supported image; reject malformed or failed responses without claiming a saved image. */
export async function uploadImage(file: File): Promise<{ imageUrl: string }> {
    if (!types.has(file.type) || file.size <= 0 || file.size > IMAGE_UPLOAD_LIMIT.maxBytes)
        throw new Error(`Choose a JPEG, PNG, WebP or GIF image up to ${IMAGE_UPLOAD_LIMIT.label}.`);
    const token = localStorage.getItem('messmaster-token');
    if (!token) throw new Error('Sign in before uploading an image.');
    const response = await fetch(`${API_BASE}/upload`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': file.type }, body: file,
    });
    const value: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new Error('Image upload failed. Please retry.');
    const imageUrl = value && typeof value === 'object' && 'imageUrl' in value ? value.imageUrl : null;
    if (typeof imageUrl !== 'string' || new URL(imageUrl).protocol !== 'https:') throw new Error('Image upload could not be verified.');
    return { imageUrl };
}
