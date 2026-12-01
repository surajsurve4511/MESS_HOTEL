import { Router } from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import {invoiceBalance} from '../../products/mess/collections.js';
import {logger} from '../../platform/observability/logger.js';

const router = Router();

// GET /api/dashboard/stats
router.get('/stats', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { data: orgMesses } = await supabaseAdmin.from('messes').select('id').eq('org_id', orgId);
        const messIds = (orgMesses || []).map(m => m.id);

        if (messIds.length === 0) {
            return res.json({ totalSubscribers: 0, totalMesses: 0, activeWorkers: 0, pendingTasks: 0 });
        }

        const [subscriberCount, workerCount, taskCount] = await Promise.all([
            supabaseAdmin.from('subscribers').select('id', { count: 'exact', head: true }).in('mess_id', messIds).eq('status', 'active').then(r => r.count || 0).catch(() => 0),
            supabaseAdmin.from('workers').select('id', { count: 'exact', head: true }).in('mess_id', messIds).eq('status', 'active').then(r => r.count || 0).catch(() => 0),
            supabaseAdmin.from('tasks').select('id', { count: 'exact', head: true }).in('mess_id', messIds).neq('status', 'done').then(r => r.count || 0).catch(() => 0),
        ]);

        res.json({
            totalSubscribers: subscriberCount,
            totalMesses: messIds.length,
            activeWorkers: workerCount,
            pendingTasks: taskCount,
        });
    } catch (err) {
        console.error('Dashboard stats error:', err);
        res.status(500).json({ error: 'Failed to fetch dashboard stats' });
    }
});

// GET /api/dashboard/messes
router.get('/messes', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { data: messes, error } = await supabaseAdmin
            .from('messes')
            .select('*')
            .eq('org_id', orgId)
            .eq('is_active', true)
            .order('name');

        if (error) throw error;

        // Get subscriber and worker counts for each mess
        const enriched = await Promise.all(
            (messes || []).map(async (m) => {
                const [subCount, workerCount] = await Promise.all([
                    supabaseAdmin.from('subscribers').select('id', { count: 'exact', head: true }).eq('mess_id', m.id).eq('status', 'active').then(r => r.count || 0),
                    supabaseAdmin.from('workers').select('id', { count: 'exact', head: true }).eq('mess_id', m.id).eq('status', 'active').then(r => r.count || 0),
                ]);
                return { ...m, subscriber_count: subCount, worker_count: workerCount };
            })
        );

        res.json(enriched);
    } catch (err) {
        console.error('Dashboard messes error:', err);
        res.status(500).json({ error: 'Failed to fetch messes' });
    }
});

// GET /api/dashboard/alerts
router.get('/alerts', async (req, res) => {
    try {
        const orgId = req.user.org_id;
        const { data: orgMesses } = await supabaseAdmin.from('messes').select('id').eq('org_id', orgId);
        const messIds = (orgMesses || []).map(m => m.id);
        const alerts = [];

        if (messIds.length === 0) return res.json(alerts);

        // Low stock alerts
        const { data: allInventory } = await supabaseAdmin
            .from('mess_inventory')
            .select('current_stock, reorder_threshold, ingredients(name), messes(name)')
            .in('mess_id', messIds)
            .limit(50);

        if (allInventory) {
            for (const item of allInventory) {
                if (item.current_stock <= item.reorder_threshold) {
                    alerts.push({
                        type: 'warning',
                        message: `Low stock: ${item.ingredients?.name} at ${item.messes?.name} (${item.current_stock} left)`,
                    });
                    if (alerts.length >= 5) break;
                }
            }
        }

        // Overdue invoices
        const fiveDaysAgo = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
        const { data: overdueBills, error: overdueError } = await supabaseAdmin
            .from('invoices')
            .select('id, amount_due, payments(amount), member_invoice_credit_notes(amount_paise)')
            .in('mess_id', messIds)
            .eq('status', 'generated')
            .lt('generated_at', fiveDaysAgo);

        if(overdueError)throw overdueError;
        const overdueBalances=(overdueBills??[]).map(invoiceBalance);
        if(overdueBalances.some(balance=>balance.balanceReviewRequired))throw Error('Invoice balance review required');
        const overdueCount=overdueBalances.filter(balance=>balance.remainingPaise>0).length;

        if (overdueCount && overdueCount > 0) {
            alerts.push({
                type: 'danger',
                message: `${overdueCount} subscribers have unpaid invoices`,
            });
        }

        res.json(alerts);
    } catch (err) {
        logger.error({event:'DASHBOARD_ALERTS_UNAVAILABLE'},'Dashboard alerts could not be verified');
        res.status(503).json({error:'Alerts could not be verified. Please retry.'});
    }
});

export default router;
