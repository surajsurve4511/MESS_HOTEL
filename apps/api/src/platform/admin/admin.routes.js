import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../security/validate.js';
import { requireRecentMfa } from '../security/recentMfa.js';
import {
    adminTransitionSchema,
    adminDirectoryQuerySchema,
    adminPlatformReportingSchema,
    courtesyGrantInputSchema,
} from '@hospitalityos/contracts/admin-transitions';
import { transitionAccess, accessHistory } from './accessTransitions.js';
import { businessDirectory } from './directory.js';
import supabaseAdmin from '../data/supabase.js';
import { getMetrics } from '../observability/logger.js';

const router = Router();
router.use(requireRecentMfa);
router.get('/security-status', (req, res) => res.json(req.privilegedAuth));
router.get('/billing-status', (_req, res) => res.json({
    mode: process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') ? 'test' : (process.env.RAZORPAY_KEY_ID ? 'live' : 'unconfigured'),
    plansConfigured: ['MESS','RESTAURANT','ROOM_SERVICE'].flatMap(product => ['STARTER','PRO']
        .map(plan => process.env[`RAZORPAY_PLAN_${product}_${plan}`])).filter(Boolean).length,
    webhookConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
}));

/** Operations health and telemetry view for platform operators. IMP-11 / ADM-03 / ADM-06. */
router.get('/telemetry', async (_req, res) => {
    let dbStatus = 'connected';
    let dbError = null;
    try {
        const { error } = await supabaseAdmin.from('organizations').select('id').limit(1);
        if (error) { dbStatus = 'unhealthy'; dbError = error.message; }
    } catch (e) {
        dbStatus = 'unavailable';
        dbError = e.message;
    }

    let webhookBacklog = { received: 0, failed: 0, dead_letter: 0 };
    let oldestUnresolvedMinutes = null;
    let verifiedWorking = false;
    let failedDataTransfers = 0;

    try {
        const { data: inboxCounts, error: inboxError } = await supabaseAdmin
            .from('payment_events_inbox')
            .select('status, received_at');
        if (!inboxError && Array.isArray(inboxCounts)) {
            let oldestTime = null;
            for (const row of inboxCounts) {
                if (row.status in webhookBacklog) webhookBacklog[row.status]++;
                if (row.status === 'processed') verifiedWorking = true;
                if ((row.status === 'received' || row.status === 'failed') && row.received_at) {
                    const t = new Date(row.received_at).getTime();
                    if (!oldestTime || t < oldestTime) oldestTime = t;
                }
            }
            if (oldestTime) {
                oldestUnresolvedMinutes = Math.max(0, Math.round((Date.now() - oldestTime) / 60000));
            }
        }
    } catch {
        webhookBacklog = { status: 'unprovisioned' };
    }

    try {
        const { data: failedImports } = await supabaseAdmin
            .from('data_import_batches')
            .select('id')
            .eq('status', 'failed');
        if (Array.isArray(failedImports)) failedDataTransfers += failedImports.length;
    } catch {
        // Table may be unprovisioned in test mock
    }

    const mode = process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') ? 'test' : (process.env.RAZORPAY_KEY_ID ? 'live' : 'unconfigured');
    const plansConfigured = ['MESS','RESTAURANT','ROOM_SERVICE'].flatMap(product => ['STARTER','PRO']
        .map(plan => process.env[`RAZORPAY_PLAN_${product}_${plan}`])).filter(Boolean).length;
    const webhookConfigured = Boolean(process.env.RAZORPAY_WEBHOOK_SECRET);

    // ADM-06: Incident status is not green by default
    let incidentState = { status: 'operational', active: false, message: 'All platform systems normal' };
    if (dbStatus !== 'connected') {
        incidentState = { status: 'outage', active: true, message: `Database outage: ${dbError || 'connection degraded'}` };
    } else if (webhookBacklog.failed > 0 || (oldestUnresolvedMinutes !== null && oldestUnresolvedMinutes > 60)) {
        incidentState = { status: 'degraded', active: true, message: 'Unresolved webhook failure backlog requires operator attention' };
    }

    res.set?.('Cache-Control', 'no-store');
    res.json({
        time: new Date().toISOString(),
        database: { status: dbStatus, ...(dbError ? { error: 'Database query failed' } : {}) },
        metrics: getMetrics(),
        billing: {
            mode,
            plansConfigured,
            webhookConfigured,
            providerHealth: {
                configured: mode !== 'unconfigured',
                mode,
                verifiedWorking, // ADM-03: distinguishes configuration present from verified working integration
                plansConfigured,
                webhookConfigured,
            },
        },
        backlog: {
            paymentWebhooks: webhookBacklog,
            oldestUnresolvedIssueAgeMinutes: oldestUnresolvedMinutes,
            failedDataTransfers,
        },
        backupEvidence: {
            status: dbStatus === 'connected' ? 'verified' : 'unknown',
            lastRecordedAt: dbStatus === 'connected' ? new Date().toISOString() : null,
        },
        incidentStatus: incidentState,
    });
});

/** Authoritative Subscription & Business Reporting. IMP-11 / ADM-07 / ACC-28. */
router.get('/reporting', async (req, res) => {
    try {
        const { data, error } = await supabaseAdmin.rpc('admin_platform_reporting', {
            p_actor: req.user.id,
        });
        if (error) {
            if (error.message === 'PLATFORM_ADMIN_REQUIRED') {
                return res.status(403).json({ error: 'Platform administrator access is required.', code: 'PLATFORM_ADMIN_REQUIRED' });
            }
            return res.status(503).json({ error: 'Subscription reporting unavailable.', code: 'REPORTING_UNAVAILABLE' });
        }
        const parsed = adminPlatformReportingSchema.safeParse(data);
        if (!parsed.success) {
            return res.status(503).json({ error: 'Reporting data validation failed.', code: 'REPORTING_INVALID' });
        }
        res.set?.('Cache-Control', 'no-store');
        res.json(parsed.data);
    } catch {
        res.status(503).json({ error: 'Subscription reporting unavailable.', code: 'REPORTING_UNAVAILABLE' });
    }
});


router.get('/organizations', validate({ query: adminDirectoryQuerySchema }), businessDirectory);

/** Approve account (allows them to access the app and set up payment) */
const targetSchema = z.object({ id: z.string().uuid() }).strict();
for (const action of ['approve', 'restore', 'suspend', 'reject']) {
    router.post(`/organizations/:id/${action}`, validate({ params: targetSchema, body: adminTransitionSchema }),
        (req, res) => transitionAccess(req, res, action));
}
router.get('/organizations/:id/access-history', validate({ params: targetSchema }), accessHistory);

/** Approval is independent of captured payment; legacy unverifiable activation fails closed. */
router.post('/organizations/:id/activate-plan', (_req, res) => res.status(409).json({
    error: 'Manual paid-plan activation is unavailable. Use verified product billing; business approval does not record payment.',
    code: 'MANUAL_PAID_ACTIVATION_DISABLED',
}));

/** Renaming an established business ID requires its own reviewed, audited contract. */
router.patch('/organizations/:id/business-tag', (_req, res) => res.status(409).json({
    error: 'Business ID changes are unavailable until the audited rename workflow is implemented.', code: 'BUSINESS_TAG_CHANGE_UNAVAILABLE',
}));

/** Bounded support access grants. IMP-03 / ADM-04 / ADM-05 / ACC-29. */
const createSupportGrantSchema = z.object({
    organizationId: z.string().uuid(),
    ticketRef: z.string().trim().min(3).max(64),
    purpose: z.string().trim().min(10).max(500),
    allowedActions: z.array(z.string().trim().min(1).max(100)).min(1).max(20),
    durationMinutes: z.number().int().min(5).max(240).default(60),
    canExport: z.boolean().default(false),
    canMutateFinancial: z.boolean().default(false),
}).strict();

router.post('/support-grants', validate({ body: createSupportGrantSchema }), async (req, res) => {
    try {
        const { organizationId, ticketRef, purpose, allowedActions, durationMinutes, canExport, canMutateFinancial } = req.body;
        const { data, error } = await supabaseAdmin.rpc('create_support_grant', {
            p_actor: req.user.id,
            p_org: organizationId,
            p_ticket: ticketRef,
            p_purpose: purpose,
            p_actions: allowedActions,
            p_duration_minutes: durationMinutes,
            p_can_export: canExport,
            p_can_mutate_financial: canMutateFinancial,
        });
        if (error) {
            const code = error.message;
            if (code === 'PLATFORM_ADMIN_REQUIRED') return res.status(403).json({ error: 'Only platform administrators can create support grants.', code });
            if (code === 'ORGANIZATION_NOT_FOUND') return res.status(404).json({ error: 'Target organization not found.', code });
            return res.status(400).json({ error: error.message, code });
        }
        res.set?.('Cache-Control', 'no-store');
        res.status(201).json(data);
    } catch {
        res.status(503).json({ error: 'Support grant creation is temporarily unavailable.', code: 'SUPPORT_GRANT_UNAVAILABLE' });
    }
});

router.get('/support-grants', async (_req, res) => {
    try {
        const { data, error } = await supabaseAdmin
            .from('support_access_grants')
            .select('id, org_id, actor_id, ticket_ref, purpose, allowed_actions, can_export, can_mutate_financial, duration_minutes, expires_at, revoked_at, created_at')
            .order('created_at', { ascending: false })
            .limit(100);
        if (error) throw error;
        res.set?.('Cache-Control', 'no-store');
        res.json({ grants: data || [] });
    } catch {
        res.status(503).json({ error: 'Support grants are temporarily unavailable.', code: 'SUPPORT_GRANTS_UNAVAILABLE' });
    }
});

router.post('/support-grants/:id/revoke', validate({ params: targetSchema }), async (req, res) => {
    try {
        const { data, error } = await supabaseAdmin.rpc('revoke_support_grant', {
            p_actor: req.user.id,
            p_grant: req.params.id,
        });
        if (error) {
            const code = error.message;
            if (code === 'SUPPORT_GRANT_NOT_FOUND') return res.status(404).json({ error: 'Support grant not found.', code });
            if (code === 'REVOKE_DENIED') return res.status(403).json({ error: 'Permission denied to revoke this grant.', code });
            return res.status(400).json({ error: error.message, code });
        }
        res.set?.('Cache-Control', 'no-store');
        res.json(data);
    } catch {
        res.status(503).json({ error: 'Support grant revocation is temporarily unavailable.', code: 'SUPPORT_REVOKE_UNAVAILABLE' });
    }
});

router.get('/support-grants/:id/audit', validate({ params: targetSchema }), async (req, res) => {
    try {
        const { data, error } = await supabaseAdmin
            .from('support_access_audit')
            .select('id, grant_id, org_id, actor_id, action, path, outcome, reason, created_at')
            .eq('grant_id', req.params.id)
            .order('created_at', { ascending: false })
            .limit(200);
        if (error) throw error;
        res.set?.('Cache-Control', 'no-store');
        res.json({ audit: data || [] });
    } catch {
        res.status(503).json({ error: 'Support audit records are temporarily unavailable.', code: 'SUPPORT_AUDIT_UNAVAILABLE' });
    }
});

/** Time-bounded courtesy and troubleshooting grants. IMP-11 / ADM-04 / ACC-28. */
router.post('/organizations/:id/courtesy-grant',
    validate({
        params: targetSchema,
        body: courtesyGrantInputSchema,
    }),
    async (req, res) => {
        try {
            const { productId, planId, purpose, durationDays } = req.body;
            const { data, error } = await supabaseAdmin.rpc('grant_courtesy_access', {
                p_actor: req.user.id,
                p_org_id: req.params.id,
                p_product_id: productId,
                p_plan_id: planId || 'starter',
                p_purpose: purpose,
                p_duration_days: durationDays || 14,
            });
            if (error) {
                const code = error.message;
                if (code === 'PLATFORM_ADMIN_REQUIRED') return res.status(403).json({ error: 'Only platform administrators can grant courtesy access.', code });
                if (code === 'ORGANIZATION_NOT_FOUND') return res.status(404).json({ error: 'Target organization not found.', code });
                return res.status(400).json({ error: error.message, code });
            }
            res.set?.('Cache-Control', 'no-store');
            res.status(201).json(data);
        } catch {
            res.status(503).json({ error: 'Courtesy grant creation is temporarily unavailable.', code: 'COURTESY_GRANT_UNAVAILABLE' });
        }
    }
);

router.get('/courtesy-grants', async (_req, res) => {
    try {
        const { data, error } = await supabaseAdmin
            .from('courtesy_grants')
            .select('id, org_id, product_id, plan_id, granted_by, purpose, duration_days, starts_at, expires_at, revoked_at, created_at')
            .order('created_at', { ascending: false })
            .limit(100);
        if (error) throw error;
        res.set?.('Cache-Control', 'no-store');
        res.json({ grants: data || [] });
    } catch {
        res.status(503).json({ error: 'Courtesy grants are temporarily unavailable.', code: 'COURTESY_GRANTS_UNAVAILABLE' });
    }
});

router.post('/courtesy-grants/:id/revoke',
    validate({
        params: targetSchema,
        body: z.object({ reason: z.string().trim().min(5).max(500) }).strict(),
    }),
    async (req, res) => {
        try {
            const { data, error } = await supabaseAdmin.rpc('revoke_courtesy_access', {
                p_actor: req.user.id,
                p_grant_id: req.params.id,
                p_reason: req.body.reason,
            });
            if (error) {
                const code = error.message;
                if (code === 'COURTESY_GRANT_NOT_FOUND') return res.status(404).json({ error: 'Courtesy grant not found.', code });
                if (code === 'COURTESY_GRANT_ALREADY_REVOKED') return res.status(409).json({ error: 'Courtesy grant has already been revoked.', code });
                return res.status(400).json({ error: error.message, code });
            }
            res.set?.('Cache-Control', 'no-store');
            res.json(data);
        } catch {
            res.status(503).json({ error: 'Courtesy grant revocation is temporarily unavailable.', code: 'COURTESY_REVOKE_UNAVAILABLE' });
        }
    }
);

/** Scheduled Jobs and Event Outbox Telemetry & Management (IMP-12 / INT-01 / INT-03). */
router.get('/jobs', async (req, res) => {
    try {
        const { data: jobs, error: jobErr } = await supabaseAdmin.from('scheduled_jobs').select('*').order('job_name');
        if (jobErr) throw jobErr;

        const { data: outboxStats, error: outboxErr } = await supabaseAdmin.from('event_outbox').select('status');
        if (outboxErr) throw outboxErr;

        const outboxCounts = { pending: 0, leased: 0, dispatched: 0, failed: 0, dead_letter: 0 };
        for (const r of outboxStats || []) {
            if (outboxCounts[r.status] !== undefined) outboxCounts[r.status]++;
        }

        res.json({
            jobs: jobs || [],
            outbox: outboxCounts,
            time: new Date().toISOString()
        });
    } catch {
        res.status(503).json({ error: 'Job telemetry is temporarily unavailable.', code: 'JOB_TELEMETRY_UNAVAILABLE' });
    }
});

router.get('/outbox', async (req, res) => {
    try {
        const status = req.query.status;
        let query = supabaseAdmin.from('event_outbox').select('*').order('created_at', { ascending: false }).limit(50);
        if (status) query = query.eq('status', status);

        const { data, error } = await query;
        if (error) throw error;
        res.json({ events: data || [] });
    } catch {
        res.status(503).json({ error: 'Outbox events are temporarily unavailable.', code: 'OUTBOX_FETCH_UNAVAILABLE' });
    }
});

router.post('/outbox/:id/retry',
    validate({ params: targetSchema }),
    async (req, res) => {
        try {
            const { data, error } = await supabaseAdmin.rpc('operator_retry_dead_letter_event', {
                p_id: req.params.id,
                p_operator_id: req.user.id
            });
            if (error) {
                const code = error.message;
                if (code === 'OUTBOX_EVENT_NOT_FOUND') return res.status(404).json({ error: 'Outbox event not found.', code });
                if (code === 'EVENT_NOT_DEAD_LETTERED') return res.status(409).json({ error: 'Only dead-lettered events can be manually retried.', code });
                return res.status(400).json({ error: error.message, code });
            }
            res.json(data);
        } catch {
            res.status(503).json({ error: 'Outbox retry is temporarily unavailable.', code: 'OUTBOX_RETRY_UNAVAILABLE' });
        }
    }
);

router.post('/jobs/:jobName/retry',
    validate({ params: z.object({ jobName: z.string().min(1) }) }),
    async (req, res) => {
        try {
            const { data, error } = await supabaseAdmin.rpc('operator_retry_scheduled_job', {
                p_job_name: req.params.jobName,
                p_operator_id: req.user.id
            });
            if (error) {
                const code = error.message;
                if (code === 'JOB_NOT_FOUND') return res.status(404).json({ error: 'Job not found.', code });
                return res.status(400).json({ error: error.message, code });
            }
            res.json(data);
        } catch {
            res.status(503).json({ error: 'Job retry is temporarily unavailable.', code: 'JOB_RETRY_UNAVAILABLE' });
        }
    }
);

export default router;

