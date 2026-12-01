/**
 * Reusable pagination helper.
 * 
 * Usage in route:
 *   const { limit, offset, page, pageSize } = parsePagination(req.query);
 *   // ... use LIMIT $x OFFSET $y in query
 *   // ... return { data, pagination: buildPaginationMeta(totalCount, page, pageSize) }
 */

/**
 * Parse pagination params from query string.
 * Defaults: page=1, pageSize=50, max pageSize=200
 */
export function parsePagination(query, defaults = {}) {
    const maxPageSize = defaults.maxPageSize || 200;
    const defaultPageSize = defaults.pageSize || 50;

    const page = Math.max(1, parseInt(query.page) || 1);
    const pageSize = Math.min(maxPageSize, Math.max(1, parseInt(query.pageSize || query.limit) || defaultPageSize));
    const offset = (page - 1) * pageSize;

    return { page, pageSize, limit: pageSize, offset };
}

/**
 * Build pagination metadata for response.
 */
export function buildPaginationMeta(totalCount, page, pageSize) {
    const totalPages = Math.ceil(totalCount / pageSize);
    return {
        page,
        pageSize,
        totalCount,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
    };
}

/**
 * Parse search query safely for ILIKE.
 * Returns null if no search, or a sanitized pattern.
 */
export function parseSearch(query) {
    const search = (query.search || query.q || '').trim();
    if (!search) return null;
    // Escape special LIKE characters
    const escaped = search.replace(/[%_\\]/g, '\\$&');
    return `%${escaped}%`;
}
