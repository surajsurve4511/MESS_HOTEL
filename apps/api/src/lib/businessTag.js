/**
 * Unique business identifier — one tag per property (hotel/mess/restaurant).
 * Prevents multiple trial accounts for the same establishment.
 */

const TAG_REGEX = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

export function normalizeBusinessTag(input) {
    if (!input || typeof input !== 'string') return null;
    const tag = input
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
    if (tag.length < 3) return null;
    return TAG_REGEX.test(tag) ? tag : null;
}

export function businessTagFromName(name) {
    return normalizeBusinessTag(name);
}
