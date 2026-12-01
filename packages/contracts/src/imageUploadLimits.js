/** Shared image transport limits for standalone and Vercel deployments. Codex, 2026-10-13. */
const MEBIBYTE = 1024 * 1024;

/** Return an immutable upload limit; Vercel's 4.5 MB request ceiling needs headroom. */
export function imageUploadLimits(isVercel = false) {
    const mebibytes = isVercel ? 4 : 5;
    return Object.freeze({ maxBytes: mebibytes * MEBIBYTE, label: `${mebibytes} MiB` });
}
