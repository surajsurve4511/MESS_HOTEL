/** Data transfer controls for safe CSV import preview/commit and formula-neutralized exports.
 * (IMP-06 / PLT-10 / INT-06 / ACC-08 / ACC-30 / DEC-13). Antigravity, 2026-11-24. */
import React, { useState } from 'react';
import {
    dataTransferClient,
    type ImportPreviewResult,
    type ExportJobResult,
    DataTransferError,
} from './dataTransferClient';
import type { ImportBatchReceipt } from '@hospitalityos/contracts/data-transfers';

interface DataTransferControlsProps {
    messId: string;
    onImportSuccess?: (receipt: ImportBatchReceipt) => void;
}

export default function DataTransferControls({ messId, onImportSuccess }: DataTransferControlsProps) {
    const [activeTab, setActiveTab] = useState<'export' | 'import'>('export');

    // Export states
    const [exportType, setExportType] = useState<'members' | 'attendance' | 'dues' | 'audit'>('members');
    const [exportLoading, setExportLoading] = useState(false);
    const [exportResult, setExportResult] = useState<ExportJobResult | null>(null);
    const [exportError, setExportError] = useState<string | null>(null);

    // Import states
    const [csvContent, setCsvContent] = useState('');
    const [provenance, setProvenance] = useState('');
    const [cutoverDate, setCutoverDate] = useState(new Date().toISOString().slice(0, 10));
    const [previewLoading, setPreviewLoading] = useState(false);
    const [previewResult, setPreviewResult] = useState<ImportPreviewResult | null>(null);
    const [duplicateResolutions, setDuplicateResolutions] = useState<Record<string, 'skip' | 'overwrite' | 'create_new'>>({});
    const [commitLoading, setCommitLoading] = useState(false);
    const [commitReceipt, setCommitReceipt] = useState<ImportBatchReceipt | null>(null);
    const [importError, setImportError] = useState<string | null>(null);

    // Handle Export Request
    const handleExport = async (e: React.FormEvent) => {
        e.preventDefault();
        setExportLoading(true);
        setExportError(null);
        setExportResult(null);

        try {
            const res = await dataTransferClient.requestExport({
                messId,
                exportType,
                filters: {},
            });
            setExportResult(res);
        } catch (err) {
            setExportError(err instanceof Error ? err.message : 'Failed to generate export');
        } finally {
            setExportLoading(false);
        }
    };

    // Handle File Pick
    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setImportError(null);
        setPreviewResult(null);
        setCommitReceipt(null);

        if (!provenance) {
            setProvenance(`File: ${file.name}`);
        }

        const reader = new FileReader();
        reader.onload = (event) => {
            setCsvContent((event.target?.result as string) || '');
        };
        reader.onerror = () => {
            setImportError('Failed to read selected file');
        };
        reader.readAsText(file);
    };

    // Handle Preview Request
    const handlePreview = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!csvContent.trim()) {
            setImportError('Please select or paste CSV content first.');
            return;
        }

        setPreviewLoading(true);
        setImportError(null);
        setPreviewResult(null);
        setCommitReceipt(null);

        try {
            const res = await dataTransferClient.previewImport({
                messId,
                batchType: 'members',
                csvContent,
                provenance: provenance || 'Manual CSV Import',
            });
            setPreviewResult(res);

            // Default resolutions for duplicates to 'skip'
            const initialResolutions: Record<string, 'skip' | 'overwrite' | 'create_new'> = {};
            res.duplicateRows.forEach((dup) => {
                initialResolutions[dup.rowIndex] = 'skip';
            });
            setDuplicateResolutions(initialResolutions);
        } catch (err) {
            setImportError(err instanceof Error ? err.message : 'Failed to preview CSV');
        } finally {
            setPreviewLoading(false);
        }
    };

    // Handle Commit Request
    const handleCommit = async () => {
        if (!previewResult) return;
        if (!cutoverDate) {
            setImportError('A cutover date is required under DEC-13.');
            return;
        }

        setCommitLoading(true);
        setImportError(null);

        try {
            const requestKey = crypto.randomUUID();
            const receipt = await dataTransferClient.commitImport({
                batchId: previewResult.batchId,
                messId,
                requestKey,
                cutoverDate,
                provenance: provenance || previewResult.provenance,
                duplicateResolutions,
            });

            setCommitReceipt(receipt);
            onImportSuccess?.(receipt);
        } catch (err) {
            if (err instanceof DataTransferError && err.code === 'RECENT_MFA_REQUIRED') {
                setImportError('Recent MFA assurance is required to commit financial opening balances.');
            } else {
                setImportError(err instanceof Error ? err.message : 'Failed to commit import');
            }
        } finally {
            setCommitLoading(false);
        }
    };

    return (
        <section className="hos-panel" aria-label="Data Import and Export Controls">
            <header className="hos-heading">
                <h2>Data Management & Transfers</h2>
                <p>Audited, formula-safe data exports and resumable roster imports (DEC-13 / INT-06 / PLT-10).</p>
            </header>

            <nav className="hos-tabs" aria-label="Transfer options">
                <button
                    type="button"
                    className={`hos-tab ${activeTab === 'export' ? 'active' : ''}`}
                    onClick={() => setActiveTab('export')}
                >
                    Export Datasets
                </button>
                <button
                    type="button"
                    className={`hos-tab ${activeTab === 'import' ? 'active' : ''}`}
                    onClick={() => setActiveTab('import')}
                >
                    Import Member Roster
                </button>
            </nav>

            {activeTab === 'export' && (
                <form onSubmit={handleExport} className="hos-form">
                    <label>
                        Dataset to export
                        <select
                            value={exportType}
                            onChange={(e) => setExportType(e.target.value as typeof exportType)}
                        >
                            <option value="members">Members Register</option>
                            <option value="attendance">Meal Attendance Records</option>
                            <option value="dues">Member Bills & Balances (Manager/Owner)</option>
                            <option value="audit">Location Audit Trail (Manager/Owner)</option>
                        </select>
                    </label>

                    <p className="hos-help">
                        All CSV cells are neutralized against spreadsheet formula injection (=, +, -, @, \t, \r, \n, %).
                        Downloads expire in 1 hour.
                    </p>

                    <button type="submit" className="hos-button" disabled={exportLoading}>
                        {exportLoading ? 'Generating Export...' : 'Generate CSV Export'}
                    </button>

                    {exportError && (
                        <p role="alert" className="hos-error">
                            {exportError}
                        </p>
                    )}

                    {exportResult && (
                        <div className="hos-callout" role="status">
                            <p><strong>Export Ready!</strong> This authorized link expires at {new Date(exportResult.expiresAt).toLocaleTimeString()}.</p>
                            <a
                                href={exportResult.downloadUrl}
                                download
                                className="hos-button hos-button-primary"
                                style={{ display: 'inline-block', marginTop: '0.5rem' }}
                            >
                                Download {exportResult.exportType}.csv
                            </a>
                        </div>
                    )}
                </form>
            )}

            {activeTab === 'import' && (
                <div className="hos-import-workspace">
                    {!commitReceipt ? (
                        <>
                            <form onSubmit={handlePreview} className="hos-form">
                                <label>
                                    Select CSV File
                                    <input
                                        type="file"
                                        accept=".csv,text/csv"
                                        onChange={handleFileChange}
                                        disabled={previewLoading || commitLoading}
                                    />
                                </label>

                                <label>
                                    Provenance / Source Description
                                    <input
                                        type="text"
                                        placeholder="e.g. Q4 2026 Paper Register Cutover"
                                        value={provenance}
                                        onChange={(e) => setProvenance(e.target.value)}
                                        disabled={previewLoading || commitLoading}
                                        required
                                    />
                                </label>

                                <button
                                    type="submit"
                                    className="hos-button"
                                    disabled={previewLoading || !csvContent}
                                >
                                    {previewLoading ? 'Parsing & Validating...' : 'Upload & Preview'}
                                </button>
                            </form>

                            {importError && (
                                <p role="alert" className="hos-error" style={{ marginTop: '1rem' }}>
                                    {importError}
                                </p>
                            )}

                            {previewResult && (
                                <div className="hos-preview-report" style={{ marginTop: '1.5rem' }}>
                                    <h3>Import Preview Summary</h3>
                                    <p>
                                        Total rows: <strong>{previewResult.totalRows}</strong> |
                                        Valid: <span style={{ color: 'green' }}>{previewResult.validRows}</span> |
                                        Invalid: <span style={{ color: 'red' }}>{previewResult.invalidRows.length}</span> |
                                        Duplicate candidates: <span style={{ color: 'orange' }}>{previewResult.duplicateRows.length}</span>
                                    </p>

                                    {previewResult.invalidRows.length > 0 && (
                                        <div className="hos-invalid-list" style={{ marginTop: '1rem' }}>
                                            <h4>Invalid Rows (Will be skipped on commit):</h4>
                                            <ul>
                                                {previewResult.invalidRows.slice(0, 5).map((inv) => (
                                                    <li key={inv.rowIndex}>
                                                        Row {inv.rowIndex}: {inv.errors.join(', ')}
                                                    </li>
                                                ))}
                                                {previewResult.invalidRows.length > 5 && (
                                                    <li>...and {previewResult.invalidRows.length - 5} more</li>
                                                )}
                                            </ul>
                                        </div>
                                    )}

                                    {previewResult.duplicateRows.length > 0 && (
                                        <div className="hos-duplicate-list" style={{ marginTop: '1rem' }}>
                                            <h4>Duplicate Candidate Resolutions:</h4>
                                            {previewResult.duplicateRows.map((dup) => (
                                                <div key={dup.rowIndex} style={{ marginBottom: '0.5rem' }}>
                                                    <span>Row {dup.rowIndex} ({String(dup.raw?.name || '')}): </span>
                                                    <select
                                                        value={duplicateResolutions[dup.rowIndex] || 'skip'}
                                                        onChange={(e) =>
                                                            setDuplicateResolutions({
                                                                ...duplicateResolutions,
                                                                [dup.rowIndex]: e.target.value as 'skip' | 'overwrite' | 'create_new',
                                                            })
                                                        }
                                                    >
                                                        <option value="skip">Skip (Do not import)</option>
                                                        <option value="create_new">Create New Member</option>
                                                    </select>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    <div className="hos-commit-section" style={{ marginTop: '1.5rem', borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
                                        <label>
                                            Financial Cutover Date (DEC-13 Signoff)
                                            <input
                                                type="date"
                                                value={cutoverDate}
                                                onChange={(e) => setCutoverDate(e.target.value)}
                                                required
                                            />
                                        </label>

                                        <p className="hos-help">
                                            Committing adds approved members with <code>fixed_period_v1</code> billing mode and records opening balance cutover debts.
                                            <strong> No automatic customer messages will be sent (PLT-10).</strong>
                                        </p>

                                        <button
                                            type="button"
                                            className="hos-button hos-button-primary"
                                            onClick={handleCommit}
                                            disabled={commitLoading || previewResult.validRows === 0}
                                        >
                                            {commitLoading ? 'Committing Batch...' : `Commit ${previewResult.validRows} Member(s)`}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="hos-callout" role="status">
                            <h3>Import Successfully Committed!</h3>
                            <p>Batch ID: <code>{commitReceipt.batchId}</code></p>
                            <p>Committed Rows: <strong>{commitReceipt.committedRows}</strong></p>
                            <p>Skipped Rows: <strong>{commitReceipt.skippedRows}</strong></p>
                            <p>Cutover Date: <strong>{commitReceipt.cutoverDate}</strong></p>
                            {commitReceipt.replayed && <p><em>Note: This batch receipt was safely replayed.</em></p>}
                            <button
                                type="button"
                                className="hos-button"
                                onClick={() => {
                                    setCommitReceipt(null);
                                    setPreviewResult(null);
                                    setCsvContent('');
                                }}
                            >
                                Import Another Batch
                            </button>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}
