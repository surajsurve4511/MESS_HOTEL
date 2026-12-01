/** Narrow external failures before displaying their message. */
export function errorMessage(error: unknown, fallback = 'Request failed'): string {
    if (typeof error === 'string' && error) return error
    if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' && error.message) return error.message
    return fallback
}
