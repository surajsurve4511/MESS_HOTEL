import { z } from 'zod';

export declare const FORMULA_TRIGGERS: readonly string[];
export declare const MAX_IMPORT_BYTES: number;
export declare const MAX_IMPORT_ROWS: number;

export declare function sanitizeCsvCell(value: unknown): string;
export declare function formatCsvRow(fields: unknown[]): string;
export declare function parseCsvContent(
    content: string,
    options?: { maxBytes?: number; maxRows?: number }
): { headers: string[]; records: Record<string, string>[] };

export declare const importPreviewInputSchema: z.ZodObject<{
    messId: z.ZodString;
    batchType: z.ZodEnum<['members', 'opening_balances']>;
    csvContent: z.ZodString;
    provenance: z.ZodString;
}>;

export declare type ImportPreviewInput = z.infer<typeof importPreviewInputSchema>;

export declare const importCommitInputSchema: z.ZodObject<{
    batchId: z.ZodString;
    messId: z.ZodString;
    requestKey: z.ZodString;
    cutoverDate: z.ZodString;
    provenance: z.ZodString;
    duplicateResolutions: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodEnum<['skip', 'overwrite', 'create_new']>>>;
}>;

export declare type ImportCommitInput = z.infer<typeof importCommitInputSchema>;

export declare const exportRequestInputSchema: z.ZodObject<{
    messId: z.ZodString;
    exportType: z.ZodEnum<['members', 'attendance', 'dues', 'audit']>;
    filters: z.ZodDefault<z.ZodOptional<z.ZodObject<{
        startDate: z.ZodOptional<z.ZodString>;
        endDate: z.ZodOptional<z.ZodString>;
        status: z.ZodOptional<z.ZodString>;
    }>>>;
}>;

export declare type ExportRequestInput = {
    messId: string;
    exportType: 'members' | 'attendance' | 'dues' | 'audit';
    filters?: {
        startDate?: string;
        endDate?: string;
        status?: string;
    };
};

export declare const importBatchReceiptSchema: z.ZodObject<{
    batchId: z.ZodString;
    status: z.ZodLiteral<'committed'>;
    totalRows: z.ZodNumber;
    committedRows: z.ZodNumber;
    skippedRows: z.ZodNumber;
    cutoverDate: z.ZodString;
    replayed: z.ZodBoolean;
}>;

export declare type ImportBatchReceipt = z.infer<typeof importBatchReceiptSchema>;
