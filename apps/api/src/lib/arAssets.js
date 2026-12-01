/** AR asset URL validation for dish metadata. Author: Codex. Date: 2026-10-01. */
import { z } from 'zod';

export const MAX_AR_ASSET_URL_LENGTH = 2048;
const UNSAFE_URL_CHARACTERS = /[\s\u0000-\u001f\u007f\\]|%(?:0[0-9a-f]|1[0-9a-f]|7f)/i;
const LOCAL_MODEL_PATH = /^\/models\/(?:[a-z0-9_-]+\/)*[a-z0-9][a-z0-9._-]*\.(glb|usdz)$/i;

/** Return whether a URL points to an allowed model type; never fetch the asset. */
export function isValidArAssetUrl(value, extension) {
    if (typeof value !== 'string' || value.length > MAX_AR_ASSET_URL_LENGTH) return false;
    if (UNSAFE_URL_CHARACTERS.test(value)) return false;
    if (value.startsWith('/')) {
        return LOCAL_MODEL_PATH.test(value) && value.toLowerCase().endsWith(`.${extension}`);
    }
    if (!/^https:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value)) return false;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password && !url.hash
            && url.pathname.toLowerCase().endsWith(`.${extension}`);
    } catch {
        return false;
    }
}

/** Build an optional, nullable URL field; an empty string explicitly removes its asset. */
export function arAssetUrlSchema(extension) {
    return z.string().max(MAX_AR_ASSET_URL_LENGTH)
        .refine(value => value === '' || isValidArAssetUrl(value, extension), {
            message: `Use an HTTPS .${extension} URL or a /models/ .${extension} path`,
        })
        .nullable().optional().transform(value => value === '' ? null : value);
}

// A GLB enables the 3D viewer; an optional USDZ supplies a prepared iOS AR asset.
export const arAssetFields = {
    ar_model_url: arAssetUrlSchema('glb'),
    ar_ios_model_url: arAssetUrlSchema('usdz'),
};
