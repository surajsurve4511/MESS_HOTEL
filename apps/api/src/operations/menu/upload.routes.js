/** Authorized, bounded menu-image uploads; storage setup is an operator action. Codex, 2026-10-10. */
import express from 'express';
import { randomUUID } from 'node:crypto';
import supabaseAdmin from '../../platform/data/supabase.js';
import { logger } from '../../platform/observability/logger.js';
import { imageUploadLimits } from '@hospitalityos/contracts/image-upload-limits';

const router = express.Router();
const BUCKET = 'dish-images';
const { maxBytes: MAX_BYTES, label: MAX_SIZE_LABEL } = imageUploadLimits(Boolean(process.env.VERCEL));
const extensions = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp'], ['image/gif', 'gif']]);
const orgPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Check the declared image format against its signature; this is not a full image decoder. */
function matchesImage(buffer, mime) {
    if (mime === 'image/jpeg') return buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
    if (mime === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (mime === 'image/gif') return ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii'));
    return mime === 'image/webp' && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
}

/** Persist under server-owned business/UUID names; storage failure never produces a successful URL. */
async function saveImage(req, res, buffer, mime) {
    if (!orgPattern.test(req.user?.org_id ?? '')) return res.status(403).json({ error: 'Business authority is required.' });
    if (!extensions.has(mime)) return res.status(415).json({ error: 'Use a JPEG, PNG, WebP or GIF image.' });
    if (!Buffer.isBuffer(buffer) || !buffer.length) return res.status(400).json({ error: 'Image data is required.' });
    if (buffer.length > MAX_BYTES) return res.status(413).json({ error: `Image must be ${MAX_SIZE_LABEL} or smaller.` });
    if (!matchesImage(buffer, mime)) return res.status(400).json({ error: 'Image content does not match its format.' });
    const path = `${req.user.org_id}/${randomUUID()}.${extensions.get(mime)}`;
    try {
        const bucket = supabaseAdmin.storage.from(BUCKET);
        const { data, error } = await bucket.upload(path, buffer, { contentType: mime, upsert: false });
        if (error || data?.path !== path) throw Error('UPLOAD_UNCONFIRMED');
        const { data: urlData } = bucket.getPublicUrl(path);
        if (!urlData?.publicUrl || new URL(urlData.publicUrl).protocol !== 'https:') throw Error('UPLOAD_URL_UNAVAILABLE');
        return res.json({ imageUrl: urlData.publicUrl, filename: path });
    } catch {
        logger.warn({ event: 'DISH_IMAGE_UPLOAD_UNCONFIRMED' }, 'Menu image upload could not be verified');
        return res.status(503).json({ error: 'Image upload could not be verified. Please retry.' });
    }
}

// The app mounts current identity/business/product guards before this bounded parser.
router.post('/', express.raw({ type: () => true, limit: MAX_BYTES }), (req, res) =>
    saveImage(req, res, req.body, req.get('content-type')?.split(';')[0].trim().toLowerCase()));

/** Legacy JSON callers remain supported; malformed base64 is rejected before decoding or storage. */
router.post('/url', (req, res) => {
    const { base64, mimeType } = req.body ?? {};
    if (typeof base64 !== 'string' || !base64.length || base64.length > Math.ceil(MAX_BYTES / 3) * 4)
        return res.status(400).json({ error: 'Bounded base64 image data is required.' });
    if (base64.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64))
        return res.status(400).json({ error: 'Valid base64 image data is required.' });
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.toString('base64') !== base64) return res.status(400).json({ error: 'Valid base64 image data is required.' });
    return saveImage(req, res, buffer, mimeType || 'image/jpeg');
});

/** Parser failures return bounded JSON instead of an HTML stack trace. */
router.use((error, _req, res, next) => {
    if (error.type === 'entity.too.large') return res.status(413).json({ error: `Image must be ${MAX_SIZE_LABEL} or smaller.` });
    if (error.status === 400 || error.status === 415) return res.status(error.status).json({ error: 'Image request could not be read.' });
    return next(error);
});

export default router;
