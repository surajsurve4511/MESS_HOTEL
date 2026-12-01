/** Unit tests for DataTransferControls (IMP-06 / PLT-10 / INT-06).
 * Antigravity, 2026-11-24. */
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DataTransferControls from './DataTransferControls';
import {
    sanitizeCsvCell,
    formatCsvRow,
    parseCsvContent,
    importPreviewInputSchema,
    importCommitInputSchema,
    exportRequestInputSchema,
    importBatchReceiptSchema,
} from '@hospitalityos/contracts/data-transfers';

const messId = '20000000-0000-4000-8000-000000000001';

describe('DataTransferControls static markup tests', () => {
    it('renders export tab by default with dataset options', () => {
        const html = renderToStaticMarkup(createElement(DataTransferControls, { messId }));
        expect(html).toContain('Data Management &amp; Transfers');
        expect(html).toContain('Export Datasets');
        expect(html).toContain('Import Member Roster');
        expect(html).toContain('Members Register');
        expect(html).toContain('Meal Attendance Records');
        expect(html).toContain('Member Bills &amp; Balances (Manager/Owner)');
        expect(html).toContain('Location Audit Trail (Manager/Owner)');
        expect(html).toContain('Generate CSV Export');
    });

    it('validates import preview schema requirements', () => {
        const valid = {
            messId,
            batchType: 'members',
            csvContent: 'name,phone\nAlice,9876543210',
            provenance: 'Q4 2026 Roster',
        };
        expect(importPreviewInputSchema.safeParse(valid).success).toBe(true);

        // Missing provenance
        expect(importPreviewInputSchema.safeParse({ ...valid, provenance: 'hi' }).success).toBe(false);

        // Invalid batch type
        expect(importPreviewInputSchema.safeParse({ ...valid, batchType: 'invalid' }).success).toBe(false);
    });

    it('validates import commit schema requirements under DEC-13', () => {
        const valid = {
            batchId: '30000000-0000-4000-8000-000000000001',
            messId,
            requestKey: '40000000-0000-4000-8000-000000000001',
            cutoverDate: '2026-11-01',
            provenance: 'Approved Cutover',
            duplicateResolutions: { '1': 'skip' },
        };
        expect(importCommitInputSchema.safeParse(valid).success).toBe(true);

        // Invalid cutover date format
        expect(importCommitInputSchema.safeParse({ ...valid, cutoverDate: '01-11-2026' }).success).toBe(false);

        // Missing request key
        expect(importCommitInputSchema.safeParse({ ...valid, requestKey: 'not-a-uuid' }).success).toBe(false);
    });

    it('validates export request schema', () => {
        const valid = {
            messId,
            exportType: 'dues',
            filters: { startDate: '2026-11-01', endDate: '2026-11-30' },
        };
        expect(exportRequestInputSchema.safeParse(valid).success).toBe(true);

        // Invalid export type
        expect(exportRequestInputSchema.safeParse({ ...valid, exportType: 'passwords' }).success).toBe(false);
    });

    it('validates import receipt schema', () => {
        const valid = {
            batchId: '30000000-0000-4000-8000-000000000001',
            status: 'committed',
            totalRows: 100,
            committedRows: 98,
            skippedRows: 2,
            cutoverDate: '2026-11-01',
            replayed: false,
        };
        expect(importBatchReceiptSchema.safeParse(valid).success).toBe(true);
    });
});
