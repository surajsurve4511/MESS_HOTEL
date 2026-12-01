/** Explicit menu-image storage setup; never imported by request handlers. Codex, 2026-10-10. */
export const DISH_IMAGE_BUCKET = 'dish-images';
export const dishImagePolicy = Object.freeze({ public: true, fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: Object.freeze(['image/jpeg', 'image/png', 'image/webp', 'image/gif']) });

/** Bind an operator action to the exact hosted project before any provider request. */
export function validateStorageProject(project, url) {
    if (!/^[a-z0-9]{20}$/.test(project ?? '')) throw Error('Explicit Supabase project reference required.');
    if (url !== `https://${project}.supabase.co` && url !== `https://${project}.supabase.co/`)
        throw Error('Storage project and configured API URL do not match.');
}

/** Verify existing policy without modifying visibility, limits, files or permissions. */
function verifyBucket(bucket) {
    const mime = bucket?.allowed_mime_types;
    if (bucket?.id !== DISH_IMAGE_BUCKET || bucket.public !== true || bucket.file_size_limit !== dishImagePolicy.fileSizeLimit
        || !Array.isArray(mime) || mime.length !== dishImagePolicy.allowedMimeTypes.length
        || !dishImagePolicy.allowedMimeTypes.every(type => mime.includes(type))) throw Error('DISH_IMAGE_BUCKET_POLICY_REVIEW_REQUIRED');
}

/** Check or explicitly create the fixed bucket. Outages/denials never authorize creation. */
export async function prepareDishImageStorage(storage, create = false) {
    const current = await storage.getBucket(DISH_IMAGE_BUCKET);
    if (!current.error) { verifyBucket(current.data); return { bucket: DISH_IMAGE_BUCKET, status: 'verified' }; }
    if (String(current.error.statusCode ?? current.error.status) !== '404') throw Error('DISH_IMAGE_BUCKET_CHECK_UNAVAILABLE');
    if (!create) throw Error('DISH_IMAGE_BUCKET_MISSING');
    const result = await storage.createBucket(DISH_IMAGE_BUCKET, { ...dishImagePolicy, allowedMimeTypes: [...dishImagePolicy.allowedMimeTypes] });
    if (result.error) throw Error('DISH_IMAGE_BUCKET_CREATE_UNCONFIRMED');
    const confirmed = await storage.getBucket(DISH_IMAGE_BUCKET);
    if (confirmed.error) throw Error('DISH_IMAGE_BUCKET_CREATE_UNCONFIRMED');
    verifyBucket(confirmed.data);
    return { bucket: DISH_IMAGE_BUCKET, status: 'created-and-verified' };
}
