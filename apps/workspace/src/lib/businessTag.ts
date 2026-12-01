/** Client-side business tag normalization (must match server) */
export function normalizeBusinessTag(input: string): string | null {
    if (!input?.trim()) return null
    const tag = input
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40)
    if (tag.length < 3) return null
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(tag)) return null
    return tag
}

export function suggestBusinessTag(name: string): string {
    return normalizeBusinessTag(name) || ''
}
