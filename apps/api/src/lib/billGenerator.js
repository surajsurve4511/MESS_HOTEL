/**
 * billGenerator.js — PDF receipt generation for restaurant orders
 *
 * Uses pdfkit to generate a thermal-printer-friendly A4 receipt.
 * Called by the GET /api/restaurant/orders/:id/bill endpoint.
 */

import PDFDocument from 'pdfkit';
import { BILL_RECEIPT_DISCLOSURE } from '@hospitalityos/contracts/finance';
import supabaseAdmin from '../platform/data/supabase.js';

// ────────────────── CONSTANTS ──────────────────

const BILLABLE_STATUSES = ['served', 'billed', 'paid', 'completed'];
const DEFAULT_TAX_RATE = 0.05; // 5%
const MAX_DISH_NAME = 30;

// Colors
const C = {
    black: '#111827',
    dark: '#374151',
    muted: '#6B7280',
    light: '#9CA3AF',
    divider: '#D1D5DB',
    accent: '#E65100',
    bg: '#F9FAFB',
};

// ────────────────── DATA FETCHER ──────────────────

export async function fetchBillData(orderId, expectedMessId) {
    if (!expectedMessId) return { error: 'Bill location is required', status: 400 };
    // 1. Order with table + floor
    const { data: order, error: orderErr } = await supabaseAdmin
        .from('restaurant_orders')
        .select(`
            id, mess_id, order_number, order_type, status, covers,
            subtotal, discount_type, discount_value, discount_reason,
            tax_amount, service_charge, packing_charge, delivery_charge,
            tip_amount, total_amount, round_off,
            payment_method, payment_status, payment_splits, paid_at,
            special_instructions, customer_name, customer_phone,
            created_at, confirmed_at, billed_at,
            table:restaurant_tables(table_number, floor:restaurant_floors(name)),
            mess:messes(id, name, address, timezone, org:organizations(name)),
            waiter:profiles!restaurant_orders_waiter_id_fkey(name)
        `)
        .eq('id', orderId)
        .eq('mess_id', expectedMessId)
        .single();

    if (orderErr) return { error: 'Bill data is unavailable', status: 503 };
    if (!order || order.mess_id !== expectedMessId) return { error: 'Order not found', status: 404 };
    if (order.mess?.id !== expectedMessId || !order.mess.org) return { error: 'Bill location is unavailable', status: 503 };

    if (!BILLABLE_STATUSES.includes(order.status)) {
        return {
            error: 'ORDER_NOT_BILLED',
            message: `Order is in '${order.status}' state. Bill can only be generated for: ${BILLABLE_STATUSES.join(', ')}`,
            status: 400,
        };
    }

    // 2. Order items with dish info
    const { data: items, error: itemsErr } = await supabaseAdmin
        .from('restaurant_order_items')
        .select(`
            id, quantity, unit_price, subtotal, variant_name,
            cooking_notes, status, is_complimentary, is_returned,
            dish:dishes(name, category, is_veg)
        `)
        .eq('order_id', orderId)
        .order('id', { ascending: true });

    if (itemsErr || !Array.isArray(items)) {
        return { error: 'Bill items are unavailable', status: 503 };
    }

    return {
        order,
        items,
        orgName: order.mess.org.name || '',
    };
}


// ────────────────── PDF GENERATOR ──────────────────

/**
 * Generate a PDF receipt and pipe it directly to the response stream.
 *
 * @param {object} billData - { order, items, orgName }
 * @param {import('express').Response} res - Express response
 */
export function generateBillPDF({ order, items, orgName }, res) {
    const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 50, bottom: 50, left: 60, right: 60 },
        bufferPages: false,
        info: {
            Title: `Receipt - ${order.order_number}`,
            Author: orgName || 'MessMaster Pro',
            Subject: 'Restaurant Order Receipt',
        },
    });

    const safeFilename = `receipt-${order.order_number || 'order'}.pdf`;

    // Set response headers
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    doc.pipe(res);

    const pageW = doc.page.width;
    const marginL = doc.page.margins.left;
    const marginR = doc.page.margins.right;
    const contentW = pageW - marginL - marginR;

    let y = doc.y;

    // ════════════════ HEADER ════════════════

    // Org Name
    if (orgName) {
        doc.fontSize(18).font('Helvetica-Bold').fillColor(C.black);
        doc.text(orgName, marginL, y, { align: 'center', width: contentW });
        y = doc.y + 2;
    }

    // Mess Name
    if (order.mess?.name) {
        doc.fontSize(12).font('Helvetica').fillColor(C.dark);
        doc.text(order.mess.name, marginL, y, { align: 'center', width: contentW });
        y = doc.y + 2;
    }

    // Address
    if (order.mess?.address) {
        doc.fontSize(9).font('Helvetica').fillColor(C.muted);
        doc.text(order.mess.address, marginL, y, { align: 'center', width: contentW });
        y = doc.y;
    }

    y += 10;
    drawDivider(doc, marginL, y, contentW);
    y += 12;

    // ════════════════ ORDER INFO ════════════════

    doc.fontSize(10).font('Helvetica-Bold').fillColor(C.black);

    // Bill No
    const billLabel = `Bill No: ${order.order_number || '—'}`;
    doc.text(billLabel, marginL, y);
    y = doc.y + 3;

    // Table
    const tableName = order.table?.table_number || '—';
    const floorName = order.table?.floor?.name || '';
    const tableStr = floorName ? `Table: ${tableName} (${floorName})` : `Table: ${tableName}`;
    doc.font('Helvetica').fontSize(10).fillColor(C.dark);
    doc.text(tableStr, marginL, y);
    y = doc.y + 3;

    // Order Type
    const orderTypeLabel = formatOrderType(order.order_type);
    doc.text(`Type: ${orderTypeLabel}`, marginL, y);
    y = doc.y + 3;

    // Covers
    if (order.covers && order.covers > 1) {
        doc.text(`Covers: ${order.covers}`, marginL, y);
        y = doc.y + 3;
    }

    // Date/Time
    const dateStr = formatDateTime(order.created_at, order.mess?.timezone);
    doc.text(`Date: ${dateStr}`, marginL, y);
    y = doc.y + 3;

    // Waiter
    if (order.waiter?.name) {
        doc.text(`Staff: ${order.waiter.name}`, marginL, y);
        y = doc.y + 3;
    }

    // Customer
    if (order.customer_name) {
        doc.text(`Customer: ${order.customer_name}`, marginL, y);
        y = doc.y + 3;
    }

    y += 6;
    drawDivider(doc, marginL, y, contentW);
    y += 12;

    // ════════════════ ITEMS TABLE ════════════════

    const colItem = marginL;
    const colQty = marginL + contentW - 130;
    const colPrice = marginL + contentW - 70;

    // Header row
    doc.fontSize(10).font('Helvetica-Bold').fillColor(C.dark);
    doc.text('Item', colItem, y, { width: colQty - colItem - 10 });
    doc.text('Qty', colQty, y, { width: 50, align: 'center' });
    doc.text('Amount', colPrice, y, { width: 70, align: 'right' });
    y = doc.y + 6;

    // Thin separator
    doc.strokeColor(C.divider).lineWidth(0.5)
        .moveTo(marginL, y).lineTo(marginL + contentW, y).stroke();
    y += 8;

    // Item rows
    doc.font('Helvetica').fontSize(10).fillColor(C.black);

    for (const item of items) {
        // Skip cancelled/returned items
        if (item.status === 'cancelled' || item.is_returned) continue;

        const dishName = truncate(item.dish?.name || 'Unknown Dish', MAX_DISH_NAME);
        const variant = item.variant_name ? ` (${item.variant_name})` : '';
        const displayName = truncate(`${dishName}${variant}`, MAX_DISH_NAME + 10);

        const qty = item.quantity || 1;
        const lineTotal = Number(item.subtotal || 0);

        // Complimentary items
        const priceStr = item.is_complimentary
            ? 'COMP'
            : `Rs. ${lineTotal.toFixed(2)}`;

        doc.fillColor(C.black);
        doc.text(displayName, colItem, y, { width: colQty - colItem - 10 });
        const textY = y; // save baseline
        doc.text(String(qty), colQty, textY, { width: 50, align: 'center' });
        doc.text(priceStr, colPrice, textY, { width: 70, align: 'right' });
        y = doc.y + 4;

        // Cooking notes
        if (item.cooking_notes) {
            doc.fontSize(8).fillColor(C.muted).font('Helvetica-Oblique');
            doc.text(`  ${item.cooking_notes}`, colItem, y, { width: colQty - colItem - 10 });
            y = doc.y + 2;
            doc.fontSize(10).font('Helvetica');
        }

        // Page break guard
        if (y > doc.page.height - 200) {
            doc.addPage();
            y = doc.page.margins.top;
        }
    }

    y += 4;
    drawDivider(doc, marginL, y, contentW);
    y += 12;

    // ════════════════ TOTALS ════════════════

    const totalsX = marginL + contentW - 200;
    const totalsValX = marginL + contentW - 70;
    const totalsW = 70;

    doc.font('Helvetica').fontSize(10).fillColor(C.dark);

    // Subtotal
    const subtotal = Number(order.subtotal || 0);
    y = drawTotalLine(doc, 'Subtotal', subtotal, totalsX, totalsValX, totalsW, y);

    // Discount
    const discountVal = Number(order.discount_value || 0);
    if (discountVal > 0) {
        const discLabel = order.discount_type === 'percentage'
            ? `Discount (${discountVal}%)`
            : 'Discount';
        const discAmount = order.discount_type === 'percentage'
            ? subtotal * (discountVal / 100)
            : discountVal;
        y = drawTotalLine(doc, discLabel, -discAmount, totalsX, totalsValX, totalsW, y, C.accent);
    }

    // Tax
    const taxAmount = Number(order.tax_amount || 0);
    if (taxAmount > 0) {
        const taxPercent = subtotal > 0 ? ((taxAmount / subtotal) * 100).toFixed(1) : '5.0';
        y = drawTotalLine(doc, `Tax (${taxPercent}%)`, taxAmount, totalsX, totalsValX, totalsW, y);
    }

    // Service charge
    const serviceCharge = Number(order.service_charge || 0);
    if (serviceCharge > 0) {
        y = drawTotalLine(doc, 'Service Charge', serviceCharge, totalsX, totalsValX, totalsW, y);
    }

    // Packing charge
    const packingCharge = Number(order.packing_charge || 0);
    if (packingCharge > 0) {
        y = drawTotalLine(doc, 'Packing', packingCharge, totalsX, totalsValX, totalsW, y);
    }

    // Delivery charge
    const deliveryCharge = Number(order.delivery_charge || 0);
    if (deliveryCharge > 0) {
        y = drawTotalLine(doc, 'Delivery', deliveryCharge, totalsX, totalsValX, totalsW, y);
    }

    // Round off
    const roundOff = Number(order.round_off || 0);
    if (Math.abs(roundOff) > 0.001) {
        y = drawTotalLine(doc, 'Round Off', roundOff, totalsX, totalsValX, totalsW, y);
    }

    // Tip
    const tipAmount = Number(order.tip_amount || 0);
    if (tipAmount > 0) {
        y = drawTotalLine(doc, 'Tip', tipAmount, totalsX, totalsValX, totalsW, y);
    }

    // Grand Total
    y += 4;
    doc.strokeColor(C.black).lineWidth(1)
        .moveTo(totalsX, y).lineTo(marginL + contentW, y).stroke();
    y += 8;

    // Stored order total excludes the separately collected tip; receipt tender includes it.
    const total = (Math.round(Number(order.total_amount || 0) * 100) + Math.round(tipAmount * 100)) / 100;
    doc.font('Helvetica-Bold').fontSize(13).fillColor(C.black);
    doc.text('TOTAL', totalsX, y);
    doc.text(`Rs. ${total.toFixed(2)}`, totalsValX, y, { width: totalsW, align: 'right' });
    y = doc.y + 6;

    doc.strokeColor(C.black).lineWidth(1)
        .moveTo(totalsX, y).lineTo(marginL + contentW, y).stroke();
    y += 14;

    // ════════════════ PAYMENT INFO ════════════════

    drawDivider(doc, marginL, y, contentW);
    y += 10;

    doc.font('Helvetica').fontSize(10).fillColor(C.dark);

    if (order.payment_status === 'paid' || order.paid_at) {
        const method = order.payment_splits?.length > 1 ? 'Split' : formatPaymentMethod(order.payment_splits?.[0]?.method || order.payment_method);
        doc.text(`Paid: Rs. ${total.toFixed(2)} (${method})`, marginL, y, {
            align: 'center', width: contentW,
        });
        y = doc.y + 4;

        if (order.paid_at) {
            doc.fontSize(9).fillColor(C.muted);
            doc.text(`Payment received: ${formatDateTime(order.paid_at, order.mess?.timezone)}`, marginL, y, {
                align: 'center', width: contentW,
            });
            y = doc.y;
        }

        // Split payments
        if (order.payment_splits && Array.isArray(order.payment_splits) && order.payment_splits.length > 1) {
            y += 6;
            doc.fontSize(9).fillColor(C.muted);
            doc.text('Split Payment:', marginL, y);
            y = doc.y + 2;
            for (const split of order.payment_splits) {
                doc.text(
                    `  ${formatPaymentMethod(split.method)}: Rs. ${Number(split.amount || 0).toFixed(2)}`,
                    marginL, y,
                );
                y = doc.y + 1;
            }
        }
    } else {
        doc.font('Helvetica-Bold').fillColor(C.accent);
        doc.text('** PAYMENT PENDING **', marginL, y, {
            align: 'center', width: contentW,
        });
        y = doc.y;
    }

    y += 14;

    // ════════════════ FOOTER ════════════════

    drawDivider(doc, marginL, y, contentW);
    y += 14;

    doc.font('Helvetica').fontSize(10).fillColor(C.dark);
    doc.text('Thank you for dining with us!', marginL, y, {
        align: 'center', width: contentW,
    });
    y = doc.y + 4;

    doc.fontSize(9).fillColor(C.muted);
    doc.text('Please visit again', marginL, y, {
        align: 'center', width: contentW,
    });
    y = doc.y + 10;

    // Disclose reviewed non-GST status (OPS-08 / DEC-11)
    doc.fontSize(8).fillColor(C.light);
    doc.text(
        BILL_RECEIPT_DISCLOSURE,
        marginL, y,
        { align: 'center', width: contentW },
    );
    y = doc.y + 10;

    // Tiny footer with generated timestamp
    doc.fontSize(7).fillColor(C.light);
    doc.text(
        `Generated on ${new Date().toLocaleString('en-IN', { timeZone: order.mess?.timezone || 'Asia/Kolkata' })}`,
        marginL, y,
        { align: 'center', width: contentW },
    );

    // Finalize
    doc.end();
}


// ────────────────── HELPERS ──────────────────

function drawDivider(doc, x, y, width) {
    doc.strokeColor(C.divider).lineWidth(0.5)
        .moveTo(x, y).lineTo(x + width, y).stroke();
}

function drawTotalLine(doc, label, amount, labelX, valX, valW, y, color = C.dark) {
    doc.font('Helvetica').fontSize(10).fillColor(color);
    doc.text(label, labelX, y);
    const sign = amount < 0 ? '- Rs. ' : 'Rs. ';
    doc.text(`${sign}${Math.abs(amount).toFixed(2)}`, valX, y, { width: valW, align: 'right' });
    return doc.y + 3;
}

function truncate(str, max) {
    if (!str) return '';
    return str.length > max ? str.substring(0, max - 1) + '…' : str;
}

function formatOrderType(type) {
    const map = {
        dine_in: 'Dine In',
        takeaway: 'Takeaway',
        delivery: 'Delivery',
        online: 'Online',
    };
    return map[type] || type || 'Dine In';
}

function formatPaymentMethod(method) {
    if (!method) return 'Cash';
    const map = {
        cash: 'Cash',
        card: 'Card',
        upi: 'UPI',
        online: 'Online',
        split: 'Split',
    };
    return map[method.toLowerCase()] || method;
}

function formatDateTime(isoStr, timezone) {
    if (!isoStr) return '—';
    try {
        return new Date(isoStr).toLocaleString('en-IN', {
            timeZone: timezone || 'Asia/Kolkata',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
        });
    } catch {
        return new Date(isoStr).toLocaleString();
    }
}
