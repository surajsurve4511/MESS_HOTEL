import express from 'express';
import pool from '../db.js';

const router = express.Router();

// GET /api/analytics/dashboard?messId — Main dashboard stats
router.get('/dashboard', async (req, res) => {
    try {
        const { messId } = req.query;
        const orgId = req.user.org_id;

        if (!messId) return res.status(400).json({ error: 'messId required' });

        const today = new Date().toISOString().split('T')[0];
        const monthStart = today.slice(0, 7) + '-01';

        // 1. Subscriber counts
        const subResult = await pool.query(`
            SELECT 
                COUNT(*) FILTER (WHERE status = 'active') AS active_subscribers,
                COUNT(*) AS total_subscribers
            FROM subscribers WHERE mess_id = $1
        `, [messId]);

        // 2. Today's attendance
        const attendanceResult = await pool.query(`
            SELECT 
                COUNT(*) FILTER (WHERE status = 'present') AS present_today,
                COUNT(*) FILTER (WHERE status = 'absent') AS absent_today,
                COUNT(*) AS total_marked
            FROM subscriber_attendance
            WHERE mess_id = $1 AND date = $2
        `, [messId, today]);

        // 3. Task stats (today)
        const taskResult = await pool.query(`
            SELECT 
                COUNT(*) AS total_tasks,
                COUNT(*) FILTER (WHERE status = 'done') AS completed_tasks,
                COUNT(*) FILTER (WHERE status = 'in_progress') AS in_progress_tasks
            FROM tasks
            WHERE mess_id = $1 AND DATE(due_at) = $2
        `, [messId, today]);

        // 4. Inventory alerts (low/out stock)
        const inventoryResult = await pool.query(`
            SELECT 
                COUNT(*) FILTER (WHERE COALESCE(mi.current_stock, 0) <= 0) AS out_of_stock,
                COUNT(*) FILTER (WHERE COALESCE(mi.current_stock, 0) > 0 AND COALESCE(mi.current_stock, 0) <= COALESCE(mi.reorder_threshold, 5)) AS low_stock
            FROM ingredients i
            LEFT JOIN mess_inventory mi ON i.id = mi.ingredient_id AND mi.mess_id = $1
            WHERE i.org_id = $2
        `, [messId, orgId]);

        // 5. Monthly revenue: Subscriptions (paid invoices) + POS (Walk-in Cash/UPI)
        const subRevenueResult = await pool.query(`
            SELECT 
                COALESCE(SUM(p.amount), 0) AS sub_revenue,
                COUNT(DISTINCT i.id) FILTER (WHERE i.status = 'paid') AS paid_invoices,
                COUNT(DISTINCT i.id) FILTER (WHERE i.status != 'paid') AS unpaid_invoices,
                COALESCE(SUM(i.amount_due) FILTER (WHERE i.status != 'paid'), 0) AS outstanding_dues
            FROM invoices i
            LEFT JOIN payments p ON i.id = p.invoice_id AND p.paid_at >= $2::date
            WHERE i.mess_id = $1 AND i.month >= $2
        `, [messId, monthStart]);

        const posRevenueResult = await pool.query(`
            SELECT COALESCE(SUM(total_amount), 0) AS pos_revenue
            FROM pos_orders
            WHERE mess_id = $1 AND status = 'completed' AND created_at >= $2::date
        `, [messId, monthStart]);

        const subRev = parseFloat(subRevenueResult.rows[0].sub_revenue);
        const posRev = parseFloat(posRevenueResult.rows[0].pos_revenue);
        const totalRevenue = subRev + posRev;

        // 6. Active Workers
        const workersResult = await pool.query(`
            SELECT COUNT(*) AS total_workers
            FROM workers
            WHERE mess_id = $1 AND status = 'active'
        `, [messId]);

        // 7. Dishes count
        const dishesResult = await pool.query(`
            SELECT COUNT(*) AS total_dishes FROM dishes WHERE org_id = $1
        `, [orgId]);

        // 8. Today's attendance by meal
        const mealAttendance = await pool.query(`
            SELECT meal_type, 
                   COUNT(*) FILTER (WHERE status = 'present') AS present,
                   COUNT(*) FILTER (WHERE status = 'absent') AS absent
            FROM subscriber_attendance
            WHERE mess_id = $1 AND date = $2
            GROUP BY meal_type
        `, [messId, today]);

        // 9. Recent transactions (last 5)
        const recentTxns = await pool.query(`
            SELECT t.type, t.qty, t.created_at,
                   i.name AS ingredient_name, i.unit
            FROM inventory_txns t
            JOIN ingredients i ON t.ingredient_id = i.id
            WHERE t.location_id = $1 AND t.source = 'mess'
            ORDER BY t.created_at DESC LIMIT 5
        `, [messId]);

        // 10. Week attendance trend (last 7 days)
        const weekTrend = await pool.query(`
            SELECT date, 
                   COUNT(*) FILTER (WHERE status = 'present') AS present,
                   COUNT(*) FILTER (WHERE status = 'absent') AS absent
            FROM subscriber_attendance
            WHERE mess_id = $1 AND date >= (CURRENT_DATE - INTERVAL '6 days')
            GROUP BY date ORDER BY date
        `, [messId]);

        const sub = subResult.rows[0];
        const att = attendanceResult.rows[0];
        const task = taskResult.rows[0];
        const inv = inventoryResult.rows[0];

        res.json({
            subscribers: {
                active: parseInt(sub.active_subscribers),
                total: parseInt(sub.total_subscribers),
            },
            attendance: {
                present: parseInt(att.present_today),
                absent: parseInt(att.absent_today),
                totalMarked: parseInt(att.total_marked),
                byMeal: mealAttendance.rows,
            },
            tasks: {
                total: parseInt(task.total_tasks),
                completed: parseInt(task.completed_tasks),
                inProgress: parseInt(task.in_progress_tasks),
            },
            inventory: {
                outOfStock: parseInt(inv.out_of_stock),
                lowStock: parseInt(inv.low_stock),
            },
            revenue: {
                thisMonth: totalRevenue,
                posRevenue: posRev,
                subRevenue: subRev,
                paidInvoices: parseInt(subRevenueResult.rows[0].paid_invoices),
                unpaidInvoices: parseInt(subRevenueResult.rows[0].unpaid_invoices),
                outstandingDues: parseFloat(subRevenueResult.rows[0].outstanding_dues),
            },
            workers: parseInt(workersResult.rows[0].total_workers),
            dishes: parseInt(dishesResult.rows[0].total_dishes),
            recentTransactions: recentTxns.rows,
            weekTrend: weekTrend.rows,
        });
    } catch (err) {
        console.error('Dashboard analytics error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
