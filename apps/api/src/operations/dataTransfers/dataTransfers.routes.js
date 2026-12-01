/** Data transfers: safe imports, opening balance cutover (DEC-13) and audited formula-neutralized exports (INT-06 / PLT-10 / ACC-08 / ACC-30).
 * Antigravity, 2026-11-24. */
import express from 'express';
import { validate } from '../../platform/security/validate.js';
import { requireMessAccess } from '../../lib/authz.js';
import { locationAuthority } from '../../platform/security/locationAuthority.js';
import { requireRecentMfa } from '../../platform/security/recentMfa.js';
import { authenticateToken } from '../../platform/identity/auth.routes.js';
import { requireActiveOrg } from '../../platform/security/security.js';
import {
    importPreviewInputSchema,
    importCommitInputSchema,
    exportRequestInputSchema,
    importBatchReceiptSchema,
} from '@hospitalityos/contracts/data-transfers';
import { createImportPreview } from './import.service.js';
import { createExportJob, streamExportData } from './export.service.js';
import supabaseAdmin from '../../platform/data/supabase.js';
import { logger } from '../../platform/observability/logger.js';

const router = express.Router();

/** POST /api/data-transfers/preview — Upload and preview CSV without committing any records (PLT-10). */
router.post('/preview', authenticateToken, requireActiveOrg, validate({ body: importPreviewInputSchema }), async (req, res) => {
    try {
        const { messId, batchType, csvContent, provenance } = req.body;
        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const preview = await createImportPreview({
            orgId: req.user.org_id,
            messId,
            actorId: req.user.id,
            batchType,
            csvContent,
            provenance,
        });

        res.json({ data: preview, error: null });
    } catch (err) {
        logger.error({ err }, 'Import preview error');
        res.status(400).json({ data: null, error: err.message || 'Failed to process import preview' });
    }
});

/** POST /api/data-transfers/commit — Atomically commit previewed batch with approved DEC-13 cutover date (PLT-10 / DEC-13 / ACC-08). */
router.post('/commit', authenticateToken, requireActiveOrg, requireRecentMfa, validate({ body: importCommitInputSchema }), async (req, res) => {
    try {
        const { batchId, messId, requestKey, cutoverDate, duplicateResolutions } = req.body;
        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        const { data, error } = await supabaseAdmin.rpc('commit_member_import_batch', {
            p_org: req.user.org_id,
            p_actor: req.user.id,
            p_mess: messId,
            p_batch: batchId,
            p_key: requestKey,
            p_cutover_date: cutoverDate,
            p_resolutions: duplicateResolutions,
        });

        if (error) {
            if (error.message.includes('OWNER_REQUIRED')) {
                return res.status(403).json({ data: null, error: 'Only the business owner can approve opening balances and commit imports under DEC-13.', code: 'OWNER_REQUIRED' });
            }
            if (error.message.includes('LOCATION_NOT_ACTIVE')) {
                return res.status(409).json({ data: null, error: 'Cannot import into an inactive or closing location.', code: 'LOCATION_NOT_ACTIVE' });
            }
            if (error.message.includes('IDEMPOTENCY_CONFLICT')) {
                return res.status(409).json({ data: null, error: 'Retry key was already used with a different import batch.', code: 'IDEMPOTENCY_CONFLICT' });
            }
            if (error.message.includes('BATCH_NOT_FOUND')) {
                return res.status(404).json({ data: null, error: 'Import batch not found.', code: 'BATCH_NOT_FOUND' });
            }
            if (error.message.includes('BATCH_NOT_PREVIEWED')) {
                return res.status(409).json({ data: null, error: 'Batch is not in previewed state or was already processed.', code: 'BATCH_NOT_PREVIEWED' });
            }
            logger.error({ err: error }, 'commit_member_import_batch RPC failed');
            return res.status(503).json({ data: null, error: 'Import commit outcome could not be verified. Retry with the same key.', code: 'COMMIT_UNVERIFIED' });
        }

        const parsed = importBatchReceiptSchema.safeParse(data);
        if (!parsed.success) {
            logger.error({ err: parsed.error, data }, 'Import batch receipt schema mismatch');
            return res.json({ data, error: null, warning: 'RECEIPT_SCHEMA_MISMATCH' });
        }

        res.json({ data: parsed.data, error: null });
    } catch (err) {
        logger.error({ err }, 'Import commit error');
        res.status(503).json({ data: null, error: 'Import outcome unverified. Retry with the same request key.', code: 'COMMIT_UNVERIFIED' });
    }
});

/** GET /api/data-transfers/batches/:id — Query import batch status. */
router.get('/batches/:id', authenticateToken, requireActiveOrg, async (req, res) => {
    try {
        const { id } = req.params;
        const { data: batch, error } = await supabaseAdmin
            .from('data_import_batches')
            .select('*')
            .eq('id', id)
            .eq('org_id', req.user.org_id)
            .single();

        if (error || !batch) {
            return res.status(404).json({ data: null, error: 'Import batch not found' });
        }

        res.json({ data: batch, error: null });
    } catch (err) {
        logger.error({ err }, 'Fetch batch error');
        res.status(500).json({ data: null, error: 'Server error' });
    }
});

/** POST /api/data-transfers/export — Create an authorized, expiring export job (INT-06 / ACC-30). */
router.post('/export', authenticateToken, requireActiveOrg, validate({ body: exportRequestInputSchema }), async (req, res) => {
    try {
        const { messId, exportType, filters } = req.body;
        const mess = await requireMessAccess(req, res, messId);
        if (!mess) return;

        // Financial dues and audit exports require manager or higher
        if (['dues', 'audit'].includes(exportType)) {
            const authority = await locationAuthority(req);
            const isManagerOrOwner = req.user.is_super_admin || authority.owner || authority.grants.some(g => ['owner', 'admin', 'manager'].includes(g.roles?.name?.toLowerCase()));
            if (!isManagerOrOwner) {
                return res.status(403).json({ data: null, error: 'Manager authority required for financial exports.', code: 'FORBIDDEN' });
            }
        }

        const job = await createExportJob({
            orgId: req.user.org_id,
            messId,
            actorId: req.user.id,
            exportType,
            filters,
        });

        res.json({ data: job, error: null });
    } catch (err) {
        logger.error({ err }, 'Create export error');
        res.status(500).json({ data: null, error: 'Failed to initiate export' });
    }
});

/** GET /api/data-transfers/exports/download/:token — Stream formula-neutralized CSV (INT-06 / ACC-30). */
router.get('/exports/download/:token', async (req, res) => {
    try {
        const { token } = req.params;
        await streamExportData({
            token,
            ip: req.ip,
            userAgent: req.headers['user-agent'],
            res,
        });
    } catch (err) {
        logger.error({ err }, 'Export download streaming error');
        if (!res.headersSent) {
            res.status(500).json({ error: 'Export streaming error' });
        }
    }
});

export default router;
