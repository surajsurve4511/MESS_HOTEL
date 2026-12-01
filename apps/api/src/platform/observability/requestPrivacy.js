/** Log route templates, never URLs containing search values or guest/recovery tokens. Codex, 2026-10-08. */
export function requestLogPath(req) {
    const template = req.route?.path;
    return typeof template === 'string' && template.startsWith('/') && template.length <= 200
        && !/[\r\n?#]/.test(template) ? template : 'UNMATCHED_ROUTE';
}
