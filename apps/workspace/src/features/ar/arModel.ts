/** Public AR asset contract and URL checks. Codex, 2026-10-01. */
export interface ARDish {
  id: string
  name: string
  ar_model_url?: string | null
  ar_ios_model_url?: string | null
  image_url?: string | null
  notes?: string | null
  price?: number
}

/** Accept hosted model files, never executable, protocol-relative or credentialed URLs. */
export function isModelUrl(value: unknown, extension: 'glb' | 'usdz'): value is string {
  // eslint-disable-next-line no-control-regex
  if (typeof value !== 'string' || !value || value.length > 2048 || /[\s\\\u0000-\u001f\u007f]|%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(value)) return false
  if (value.startsWith('/')) {
    return new RegExp(`^/models/(?:[a-z0-9_-]+/)*[a-z0-9][a-z0-9._-]*\\.${extension}$`, 'i').test(value)
  }
  if (!/^https:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash
      && url.pathname.toLowerCase().endsWith(`.${extension}`)
  } catch {
    return false
  }
}
