/** ESC/POS bytes with synthetic bills only; no printer contact or hardware qualification. */
import { expect, it } from 'vitest';
import { thermalJob } from '../operations/printing/escpos.js';
const fixture = () => ({ orgName: 'Synthetic kitchen', order: { id: 'order', order_number: 'ORD-1', order_type: 'takeaway', total_amount: 105, tip_amount: 10, payment_status: 'paid' },
    items: [{ quantity: 2, subtotal: 100, dish: { name: 'Rice' }, cooking_notes: 'Less salt' }] });
it('produces initialization/cut commands and exact stored amounts without claiming bank confirmation', () => {
    const bytes = thermalJob(fixture()); expect([...bytes.subarray(0,2)]).toEqual([27,64]); expect([...bytes.subarray(-4)]).toEqual([29,86,66,0]);
    expect(bytes.toString()).toContain('PAYABLE INR 115.00'); expect(bytes.toString()).toContain('not bank confirmation');
});
it('kitchen tickets contain instructions but no payment or customer record', () => {
    const job = fixture(); job.order.customer_phone = 'private-phone';
    const value = thermalJob(job, 'kot').toString(); expect(value).toContain('Less salt'); expect(value).not.toMatch(/INR|private-phone/);
});
it.each(['Bad\x1bcommand', 'Bad\nline', 'भोजन'])('rejects control injection or unsupported text %s', name => {
    const job = fixture(); job.items[0].dish.name = name; expect(() => thermalJob(job)).toThrow('THERMAL_TEXT_UNSUPPORTED');
});
it('bounds the number of rows', () => { const job = fixture(); job.items = Array(101).fill(job.items[0]); expect(() => thermalJob(job)).toThrow(); });
it('refuses invalid financial values', () => { const job = fixture(); job.order.total_amount = NaN; expect(() => thermalJob(job)).toThrow(); });
