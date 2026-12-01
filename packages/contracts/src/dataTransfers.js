/** Shared CSV sanitization, import preview/commit and export schemas; INT-06 / PLT-10 / ACC-08 / ACC-30 / DEC-13.
 * Antigravity, 2026-11-24. */
import { z } from 'zod';

/** Characters that trigger spreadsheet formula/DDE execution across Excel, Calc, Sheets. */
export const FORMULA_TRIGGERS = Object.freeze(['=', '+', '-', '@', '\t', '\r', '\n', '%']);

/** Maximum allowable file upload size (2 MB) and row limit (2,000 rows). */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 2000;

/**
 * Neutralizes spreadsheet formula injection (INT-06 / ACC-30).
 * Leading =, +, -, @, \t, \r, \n, or % are prefixed with a single quote.
 * Quotes inside cells are escaped as `""`, and cells with delimiters/quotes are enclosed.
 */
export function sanitizeCsvCell(value) {
    if (value === null || value === undefined) return '';
    const raw = String(value);
    const hasTrigger = FORMULA_TRIGGERS.some(trigger => raw.startsWith(trigger));
    const safeStr = hasTrigger ? `'${raw}` : raw;

    if (/[",\n\r]/.test(safeStr)) {
        return `"${safeStr.replace(/"/g, '""')}"`;
    }
    return safeStr;
}

/** Format a row of values into an RFC 4180 CSV line with formula neutralization. */
export function formatCsvRow(fields) {
    return fields.map(sanitizeCsvCell).join(',');
}

/**
 * Safe, bounded CSV parser supporting RFC 4180 quoted cells and newlines.
 * Throws explicit errors if size or row limits are exceeded.
 */
export function parseCsvContent(content, options = {}) {
    const maxBytes = options.maxBytes ?? MAX_IMPORT_BYTES;
    const maxRows = options.maxRows ?? MAX_IMPORT_ROWS;

    if (typeof content !== 'string') throw new Error('CSV content must be a string');
    if (Buffer.byteLength(content, 'utf8') > maxBytes) {
        throw new Error(`CSV content exceeds limit of ${maxBytes} bytes`);
    }

    const rows = [];
    let currentRow = [];
    let currentField = '';
    let insideQuote = false;

    for (let i = 0; i < content.length; i++) {
        const char = content[i];
        const nextChar = content[i + 1];

        if (insideQuote) {
            if (char === '"') {
                if (nextChar === '"') {
                    currentField += '"';
                    i++; // Skip escaped quote
                } else {
                    insideQuote = false;
                }
            } else {
                currentField += char;
            }
        } else {
            if (char === '"') {
                insideQuote = true;
            } else if (char === ',') {
                currentRow.push(currentField.trim());
                currentField = '';
            } else if (char === '\r') {
                if (nextChar === '\n') i++; // Handle CRLF
                currentRow.push(currentField.trim());
                currentField = '';
                if (currentRow.some(f => f.length > 0)) rows.push(currentRow);
                currentRow = [];
            } else if (char === '\n') {
                currentRow.push(currentField.trim());
                currentField = '';
                if (currentRow.some(f => f.length > 0)) rows.push(currentRow);
                currentRow = [];
            } else {
                currentField += char;
            }
        }
    }

    if (currentField.length > 0 || currentRow.length > 0) {
        currentRow.push(currentField.trim());
        if (currentRow.some(f => f.length > 0)) rows.push(currentRow);
    }

    if (rows.length === 0) return { headers: [], records: [] };
    const rawHeaders = rows[0].map(h => h.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^_+|_+$/g, ''));
    const dataRows = rows.slice(1);

    if (dataRows.length > maxRows) {
        throw new Error(`CSV row count (${dataRows.length}) exceeds maximum limit of ${maxRows} rows`);
    }

    const records = dataRows.map((row, index) => {
        const record = { _rowIndex: index + 1 };
        rawHeaders.forEach((h, colIdx) => {
            record[h] = row[colIdx] ?? '';
        });
        return record;
    });

    return { headers: rawHeaders, records };
}

/** Schema for import preview request (PLT-10). */
export const importPreviewInputSchema = z.object({
    messId: z.string().uuid('Invalid messId format'),
    batchType: z.enum(['members', 'opening_balances']),
    csvContent: z.string().min(1, 'CSV content cannot be empty').max(MAX_IMPORT_BYTES, 'File too large'),
    provenance: z.string().trim().min(3, 'Provenance description required').max(200),
}).strict();

/** Schema for import commit request (PLT-10 / DEC-13). */
export const importCommitInputSchema = z.object({
    batchId: z.string().uuid('Invalid batchId format'),
    messId: z.string().uuid('Invalid messId format'),
    requestKey: z.string().uuid('Client idempotency key required'),
    cutoverDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid cutoverDate (YYYY-MM-DD) required under DEC-13'),
    provenance: z.string().trim().min(3).max(200),
    duplicateResolutions: z.record(z.string(), z.enum(['skip', 'overwrite', 'create_new'])).default({}),
}).strict();

/** Schema for export request (INT-06). */
export const exportRequestInputSchema = z.object({
    messId: z.string().uuid('Invalid messId format'),
    exportType: z.enum(['members', 'attendance', 'dues', 'audit']),
    filters: z.object({
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        status: z.string().max(50).optional(),
    }).optional().default({}),
}).strict();

/** Schema for committed import receipt (ACC-08). */
export const importBatchReceiptSchema = z.object({
    batchId: z.string().uuid(),
    status: z.literal('committed'),
    totalRows: z.number().int().nonnegative(),
    committedRows: z.number().int().nonnegative(),
    skippedRows: z.number().int().nonnegative(),
    cutoverDate: z.string(),
    replayed: z.boolean(),
}).strict();
