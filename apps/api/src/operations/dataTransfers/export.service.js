/** Safe CSV export service with stable pagination and formula neutralization (INT-06 / ACC-30).
 * Antigravity, 2026-11-24. */
import supabaseAdmin from '../../platform/data/supabase.js';
import { formatCsvRow } from '@hospitalityos/contracts/data-transfers';
import { logger } from '../../platform/observability/logger.js';

const PAGE_SIZE = 500;

/**
 * Creates an authorized, expiring export job.
 */
export async function createExportJob({ orgId, messId, actorId, exportType, filters }) {
    const downloadToken = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1 hour expiration

    const { data: job, error } = await supabaseAdmin
        .from('data_export_jobs')
        .insert({
            org_id: orgId,
            mess_id: messId,
            actor_id: actorId,
            export_type: exportType,
            status: 'pending',
            filter_params: filters || {},
            download_token: downloadToken,
            expires_at: expiresAt,
        })
        .select()
        .single();

    if (error) throw error;

    // Log request in immutable audit table
    await supabaseAdmin
        .from('data_export_audit')
        .insert({
            export_job_id: job.id,
            org_id: orgId,
            mess_id: messId,
            actor_id: actorId,
            action: 'requested',
        });

    return {
        jobId: job.id,
        exportType: job.export_type,
        downloadToken: job.download_token,
        downloadUrl: `/api/data-transfers/exports/download/${job.download_token}`,
        expiresAt: job.expires_at,
    };
}

/**
 * Streams the exported dataset to the client with formula-injection neutralization.
 */
export async function streamExportData({ token, ip, userAgent, res }) {
    // 1. Verify download token and record audit download via RPC
    const { data: jobInfo, error: rpcErr } = await supabaseAdmin.rpc('record_export_download', {
        p_token: token,
        p_ip: ip || 'unknown',
        p_user_agent: userAgent || 'unknown',
    });

    if (rpcErr) {
        if (rpcErr.message.includes('DOWNLOAD_TOKEN_EXPIRED')) {
            return res.status(410).json({ error: 'Download link has expired. Request a new export.', code: 'EXPORT_EXPIRED' });
        }
        if (rpcErr.message.includes('DOWNLOAD_TOKEN_INVALID')) {
            return res.status(404).json({ error: 'Download token not found or invalid.', code: 'EXPORT_NOT_FOUND' });
        }
        logger.error({ err: rpcErr }, 'Failed to record export download');
        return res.status(500).json({ error: 'Export download could not be processed' });
    }

    const { exportType, messId, filterParams } = jobInfo;

    // 2. Set streaming CSV headers
    const filename = `${exportType}_export_${messId.slice(0, 8)}_${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Pragma', 'no-cache');

    let headers = [];
    if (exportType === 'members') {
        headers = ['ID', 'Name', 'Phone', 'Email', 'Status', 'Billing Mode', 'Balance Credits'];
    } else if (exportType === 'attendance') {
        headers = ['ID', 'Date', 'Meal Type', 'Status', 'Subscriber ID'];
    } else if (exportType === 'dues') {
        headers = ['Invoice ID', 'Subscriber ID', 'Amount Due (Paise)', 'Status'];
    } else if (exportType === 'audit') {
        headers = ['ID', 'Action', 'Actor ID', 'Mess ID', 'Created At'];
    }

    // Write header line
    res.write(formatCsvRow(headers) + '\r\n');

    // 3. Stable cursor-based pagination
    let lastId = null;
    let hasMore = true;
    let totalExported = 0;

    while (hasMore) {
        let rows = [];

        if (exportType === 'members') {
            let q = supabaseAdmin
                .from('subscribers')
                .select('id, status, billing_mode, balance_credits, profiles!profile_id(name, phone, email)')
                .eq('mess_id', messId)
                .order('id', { ascending: true })
                .limit(PAGE_SIZE);

            if (lastId) q = q.gt('id', lastId);
            const { data, error } = await q;
            if (error) throw error;
            rows = (data || []).map(r => [
                r.id,
                r.profiles?.name || '',
                r.profiles?.phone || '',
                r.profiles?.email || '',
                r.status || '',
                r.billing_mode || '',
                r.balance_credits || 0,
            ]);
            if (data?.length) lastId = data[data.length - 1].id;
            hasMore = data?.length === PAGE_SIZE;
        } else if (exportType === 'attendance') {
            let q = supabaseAdmin
                .from('subscriber_attendance')
                .select('id, date, meal_type, status, subscriber_id')
                .eq('mess_id', messId)
                .order('id', { ascending: true })
                .limit(PAGE_SIZE);

            if (filterParams?.startDate) q = q.gte('date', filterParams.startDate);
            if (filterParams?.endDate) q = q.lte('date', filterParams.endDate);
            if (lastId) q = q.gt('id', lastId);

            const { data, error } = await q;
            if (error) throw error;
            rows = (data || []).map(r => [r.id, r.date, r.meal_type, r.status, r.subscriber_id]);
            if (data?.length) lastId = data[data.length - 1].id;
            hasMore = data?.length === PAGE_SIZE;
        } else if (exportType === 'dues') {
            let q = supabaseAdmin
                .from('invoices')
                .select('id, subscriber_id, amount_due, status')
                .eq('mess_id', messId)
                .order('id', { ascending: true })
                .limit(PAGE_SIZE);

            if (lastId) q = q.gt('id', lastId);
            const { data, error } = await q;
            if (error) throw error;
            rows = (data || []).map(r => [r.id, r.subscriber_id, r.amount_due, r.status]);
            if (data?.length) lastId = data[data.length - 1].id;
            hasMore = data?.length === PAGE_SIZE;
        } else if (exportType === 'audit') {
            let q = supabaseAdmin
                .from('data_export_audit')
                .select('id, action, actor_id, mess_id, created_at')
                .eq('mess_id', messId)
                .order('id', { ascending: true })
                .limit(PAGE_SIZE);

            if (lastId) q = q.gt('id', lastId);
            const { data, error } = await q;
            if (error) throw error;
            rows = (data || []).map(r => [r.id, r.action, r.actor_id, r.mess_id, r.created_at]);
            if (data?.length) lastId = data[data.length - 1].id;
            hasMore = data?.length === PAGE_SIZE;
        }

        // Format and stream each row with formula neutralization
        for (const row of rows) {
            res.write(formatCsvRow(row) + '\r\n');
            totalExported++;
        }
    }

    // Update job row count
    await supabaseAdmin
        .from('data_export_jobs')
        .update({ row_count: totalExported })
        .eq('id', jobInfo.jobId);

    res.end();
}
