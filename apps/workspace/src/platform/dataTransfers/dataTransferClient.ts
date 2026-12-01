/** Data transfer client for safe imports, DEC-13 opening balances and formula-neutralized exports (IMP-06 / PLT-10 / INT-06).
 * Antigravity, 2026-11-24. */
import { API_BASE } from '../../lib/apiBase';
import type {
    ImportPreviewInput,
    ImportCommitInput,
    ExportRequestInput,
    ImportBatchReceipt,
} from '@hospitalityos/contracts/data-transfers';

function getAuthHeaders(): Record<string, string> {
    const token = localStorage.getItem('messmaster-token');
    return {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
}

export interface ImportPreviewResult {
    batchId: string;
    batchType: string;
    status: string;
    provenance: string;
    totalRows: number;
    validRows: number;
    invalidRows: Array<{ rowIndex: number; errors: string[]; raw: Record<string, unknown> }>;
    duplicateRows: Array<{ rowIndex: number; raw: Record<string, unknown>; existingSubscriberId?: string }>;
}

export interface ExportJobResult {
    jobId: string;
    exportType: string;
    downloadToken: string;
    downloadUrl: string;
    expiresAt: string;
}

export class DataTransferError extends Error {
    readonly code?: string;
    readonly status: number;

    constructor(message: string, status: number, code?: string) {
        super(message);
        this.name = 'DataTransferError';
        this.status = status;
        this.code = code;
    }
}

export const dataTransferClient = {
    async previewImport(input: ImportPreviewInput): Promise<ImportPreviewResult> {
        const res = await fetch(`${API_BASE}/data-transfers/preview`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify(input),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
            throw new DataTransferError(json.error || 'Failed to process import preview', res.status, json.code);
        }
        return json.data;
    },

    async commitImport(input: ImportCommitInput): Promise<ImportBatchReceipt> {
        const res = await fetch(`${API_BASE}/data-transfers/commit`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify(input),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
            throw new DataTransferError(json.error || 'Failed to commit import batch', res.status, json.code);
        }
        return json.data;
    },

    async requestExport(input: ExportRequestInput): Promise<ExportJobResult> {
        const res = await fetch(`${API_BASE}/data-transfers/export`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify(input),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
            throw new DataTransferError(json.error || 'Failed to request export', res.status, json.code);
        }
        return json.data;
    },
};
