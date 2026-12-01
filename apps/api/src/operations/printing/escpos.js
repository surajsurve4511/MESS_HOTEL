/** Bounded 80mm ESC/POS text jobs; no arbitrary printer commands. Codex, 2026-10-16. */
const columns = 42;
/** Reject unsupported characters instead of corrupting Unicode or injecting ESC/POS commands. */
function text(value) {
    const string = String(value ?? '');
    if (string.length > 200 || /[^\x20-\x7e]/.test(string)) throw new Error('THERMAL_TEXT_UNSUPPORTED');
    return string.match(new RegExp(`.{1,${columns}}`, 'g'))?.join('\n') ?? '';
}
/** Exact stored currency values are formatted to paise; this formatter never changes a bill. */
function money(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0 || !Number.isSafeInteger(Math.round(number * 100))) throw new Error('THERMAL_AMOUNT_INVALID');
    return `INR ${(Math.round(number * 100) / 100).toFixed(2)}`;
}
/** Build a receipt/KOT from server-owned rows; printing is not proof of payment or delivery. */
export function thermalJob({ order, items, orgName }, kind = 'receipt') {
    if (!['receipt','kot'].includes(kind) || !Array.isArray(items) || items.length > 100) throw new Error('THERMAL_INPUT_INVALID');
    const lines = [text(orgName || order.mess?.name || 'HospitalityOS'), kind === 'kot' ? 'KITCHEN ORDER TICKET' : 'BILL / STAFF RECORD',
        text(order.order_number || order.id), text(order.order_type || ''), '-'.repeat(columns)];
    for (const item of items) {
        if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 999) throw new Error('THERMAL_INPUT_INVALID');
        lines.push(text(`${item.quantity} x ${item.dish?.name || item.dish_name || 'Item'}`));
        if (item.variant_name) lines.push(text(item.variant_name));
        if (kind === 'kot' && item.cooking_notes) lines.push(text(`Note: ${item.cooking_notes}`));
        if (kind === 'receipt') lines.push(money(item.subtotal));
    }
    if (kind === 'receipt') lines.push('-'.repeat(columns), `BILL TOTAL ${money(order.total_amount)}`,
        `TIP ${money(order.tip_amount ?? 0)}`, `PAYABLE ${money((Math.round(Number(order.total_amount) * 100) + Math.round(Number(order.tip_amount ?? 0) * 100)) / 100)}`,
        text(`Payment state: ${order.payment_status || 'unverified'}`), 'Staff records are not bank confirmation.');
    lines.push('Reprint: reconcile before resending.', '', '', '');
    return Buffer.concat([Buffer.from([0x1b,0x40]), Buffer.from(lines.join('\n'), 'ascii'), Buffer.from([0x1d,0x56,0x42,0])]);
}
