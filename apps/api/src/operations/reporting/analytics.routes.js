import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import { logger } from '../../platform/observability/logger.js';
import { requireMessAccess } from '../../lib/authz.js';
import {invoiceBalance} from '../../products/mess/collections.js';

const router = express.Router();
/** A failed component query is unavailable data, never a zero-business report. */
async function checked(query) {
    const result = await query;
    if (result.error) throw result.error;
    return result;
}

// GET /api/analytics/dashboard?messId — Main dashboard stats
// MessMaster only: never combine restaurant/POS sales or turn orders into attendance.
router.get('/dashboard', async (req, res) => {
    try {
        const { messId } = req.query;
        const orgId = req.user.org_id;
        if (!messId) return res.status(400).json({ error: 'messId required' });

        // Validate mess ownership
        const { data: messCheck } = await checked(supabaseAdmin
            .from('messes')
            .select('id')
            .eq('id', messId)
            .eq('org_id', orgId)
            .single());
        if (!messCheck) return res.status(403).json({ error: 'Unauthorized mess access' });
        if (!await requireMessAccess(req, res, messId)) return;

        const today = new Date().toISOString().split('T')[0];
        const monthStart = today.slice(0, 7) + '-01';

        // 1. Subscriber counts
        const { data: allSubs } = await checked(supabaseAdmin
            .from('subscribers')
            .select('status')
            .eq('mess_id', messId));
        const activeSubs = (allSubs || []).filter(s => s.status === 'active').length;
        const totalSubs = (allSubs || []).length;

        // 2. Today's attendance
        const { data: todayAtt } = await checked(supabaseAdmin
            .from('subscriber_attendance')
            .select('status, meal_type')
            .eq('mess_id', messId)
            .eq('date', today));
        const presentToday = (todayAtt || []).filter(a => a.status === 'present').length;
        const absentToday = (todayAtt || []).filter(a => a.status === 'absent').length;

        // Meal breakdown
        const mealMap = {};
        for (const a of (todayAtt || [])) {
            if (!mealMap[a.meal_type]) mealMap[a.meal_type] = { meal_type: a.meal_type, present: 0, absent: 0 };
            if (a.status === 'present') mealMap[a.meal_type].present++;
            if (a.status === 'absent') mealMap[a.meal_type].absent++;
        }

        // 3. Task stats (today)
        const { data: todayTasks } = await checked(supabaseAdmin
            .from('tasks')
            .select('status')
            .eq('mess_id', messId)
            .gte('due_at', today)
            .lt('due_at', new Date(Date.now() + 86400000).toISOString().split('T')[0]));
        const totalTasks = (todayTasks || []).length;
        const completedTasks = (todayTasks || []).filter(t => t.status === 'done').length;
        const inProgressTasks = (todayTasks || []).filter(t => t.status === 'in_progress').length;

        // 4. Inventory alerts
        const { data: allIngredients } = await checked(supabaseAdmin
            .from('ingredients')
            .select('id')
            .eq('org_id', orgId));
        const ingredientIds = (allIngredients || []).map(i => i.id);
        let outOfStock = 0, lowStock = 0;
        if (ingredientIds.length > 0) {
            const { data: invRecords } = await checked(supabaseAdmin
                .from('mess_inventory')
                .select('current_stock, reorder_threshold')
                .eq('mess_id', messId)
                .in('ingredient_id', ingredientIds));
            for (const inv of (invRecords || [])) {
                const stock = parseFloat(inv.current_stock || 0);
                const threshold = parseFloat(inv.reorder_threshold || 5);
                if (stock <= 0) outOfStock++;
                else if (stock <= threshold) lowStock++;
            }
        }

        // 5c. Subscription invoice revenue
        const { data: monthInvoices } = await checked(supabaseAdmin
            .from('invoices')
            .select('id, status, amount_due, payments(amount), member_invoice_credit_notes(amount_paise)')
            .eq('mess_id', messId)
            .gte('month', monthStart));

        const balancedInvoices=(monthInvoices||[]).map(invoice=>({...invoice,...invoiceBalance(invoice)}));
        if(balancedInvoices.some(invoice=>invoice.balanceReviewRequired))throw Error('Invoice balance unavailable');
        const paidInvoices = balancedInvoices.filter(i => i.status === 'paid');
        const unpaidInvoices = balancedInvoices.filter(i => i.remainingPaise>0);

        const invoiceIds = paidInvoices.map(i => i.id);
        let subRev = 0;
        if (invoiceIds.length > 0) {
            const { data: payments } = await checked(supabaseAdmin
                .from('payments')
                .select('amount')
                .in('invoice_id', invoiceIds)
                .gte('paid_at', monthStart));
            subRev = (payments || []).reduce((s, p) => s + parseFloat(p.amount || 0), 0);
        }

        const outstandingDues = unpaidInvoices.reduce((s,i)=>s+i.remainingPaise,0)/100;
        const memberCreditLiability=balancedInvoices.reduce((s,i)=>s+i.memberCreditPaise,0)/100;

        // 6. Active workers
        const { count: workerCount } = await checked(supabaseAdmin
            .from('workers')
            .select('id', { count: 'exact', head: true })
            .eq('mess_id', messId)
            .eq('status', 'active'));

        // 7. Dishes
        const { count: dishCount } = await checked(supabaseAdmin
            .from('dishes')
            .select('id', { count: 'exact', head: true })
            .eq('org_id', orgId));

        // 8. Recent transactions
        const { data: recentTxns } = await checked(supabaseAdmin
            .from('inventory_txns')
            .select('type, qty, created_at, ingredients(name, unit)')
            .eq('location_id', messId)
            .eq('source', 'mess')
            .order('created_at', { ascending: false })
            .limit(5));

        const txnResult = (recentTxns || []).map(t => ({
            type: t.type, qty: t.qty, created_at: t.created_at,
            ingredient_name: t.ingredients?.name, unit: t.ingredients?.unit,
        }));

        let heatmapDays = 30;
        const timeline = req.query.timeline || '30d';
        if (timeline === '7d') heatmapDays = 7;
        else if (timeline === '90d') heatmapDays = 90;
        else if (timeline === '1y') heatmapDays = 365;

        // Attendance / Order trend based on timeline
        const trendStartDay = new Date(Date.now() - (heatmapDays - 1) * 86400000).toISOString().split('T')[0];
        const { data: timelineAtt } = await checked(supabaseAdmin
            .from('subscriber_attendance')
            .select('date, status')
            .eq('mess_id', messId)
            .gte('date', trendStartDay));

        const trendMap = {};
        for (const a of (timelineAtt || [])) {
            if (!trendMap[a.date]) trendMap[a.date] = { date: a.date, present: 0, absent: 0 };
            if (a.status === 'present') trendMap[a.date].present++;
            if (a.status === 'absent') trendMap[a.date].absent++;
        }

        const timelineTrend = Object.values(trendMap).sort((a, b) => a.date.localeCompare(b.date));

        res.json({
            subscribers: { active: activeSubs, total: totalSubs },
            attendance: {
                present: presentToday, absent: absentToday,
                totalMarked: (todayAtt || []).length,
                byMeal: Object.values(mealMap),
            },
            tasks: { total: totalTasks, completed: completedTasks, inProgress: inProgressTasks },
            inventory: { outOfStock, lowStock },
            revenue: {
                thisMonth: Math.round(subRev * 100) / 100,

                subRevenue: Math.round(subRev * 100) / 100,

                paidInvoices: paidInvoices.length,
                unpaidInvoices: unpaidInvoices.length,
                outstandingDues: Math.round(outstandingDues * 100) / 100,
                memberCreditLiability,
            },
            workers: workerCount || 0,
            dishes: dishCount || 0,
            recentTransactions: txnResult,
            timelineTrend,
        });
    } catch (err) {
        logger.error({ category: 'MESS_REPORT_UNAVAILABLE' }, 'Mess report could not be verified');
        res.status(503).json({ error: 'Mess report could not be verified. Please retry.' });
    }
});

export default router;
