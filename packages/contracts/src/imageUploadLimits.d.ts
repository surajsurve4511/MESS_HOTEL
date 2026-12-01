/** Shared browser/server image transport budget. Codex, 2026-10-13. */
export function imageUploadLimits(isVercel?: boolean): Readonly<{ maxBytes: number; label: string }>;
