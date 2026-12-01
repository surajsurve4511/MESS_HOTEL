import { Router } from 'express';
import pool from '../db.js';

const router = Router();

// GET /api/dashboard/stats
router.get('/stats', async (req, res) => {
    try {
        // Get counts from database (with fallbacks for empty tables)
        const [subscriberCount, messCount, workerCount, taskCount] = await Promise.all([
            pool.query('SELECT COUNT(*)::int as count FROM subscribers WHERE status = $1', ['active']).catch(() => ({ rows: [{ count: 0 }] })),
            pool.query('SELECT COUNT(*)::int as count FROM messes WHERE is_active = true').catch(() => ({ rows: [{ count: 0 }] })),
            pool.query("SELECT COUNT(*)::int as count FROM workers WHERE status = 'active'").catch(() => ({ rows: [{ count: 0 }] })),
            pool.query('SELECT COUNT(*)::int as count FROM tasks WHERE status != $1', ['done']).catch(() => ({ rows: [{ count: 0 }] })),
        ]);

        res.json({
            totalSubscribers: subscriberCount.rows[0]?.count || 0,
            totalMesses: messCount.rows[0]?.count || 0,
            activeWorkers: workerCount.rows[0]?.count || 0,
            pendingTasks: taskCount.rows[0]?.count || 0,
        });
    } catch (err) {
        console.error('Dashboard stats error:', err);
        res.status(500).json({ error: 'Failed to fetch dashboard stats' });
    }
});

// GET /api/dashboard/messes
router.get('/messes', async (req, res) => {
    try {
        const result = await pool.query(`
      SELECT m.*,
        (SELECT COUNT(*)::int FROM subscribers s WHERE s.mess_id = m.id AND s.status = 'active') as subscriber_count,
        (SELECT COUNT(*)::int FROM workers w WHERE w.mess_id = m.id AND w.status = 'active') as worker_count
      FROM messes m
      WHERE m.is_active = true
      ORDER BY m.name
    `);

        res.json(result.rows);
    } catch (err) {
        console.error('Dashboard messes error:', err);
        res.status(500).json({ error: 'Failed to fetch messes' });
    }
});

// GET /api/dashboard/alerts
router.get('/alerts', async (req, res) => {
    try {
        const alerts = [];

        // Low stock alerts
        const lowStock = await pool.query(`
      SELECT mi.*, i.name as ingredient_name, m.name as mess_name
      FROM mess_inventory mi
      JOIN ingredients i ON mi.ingredient_id = i.id
      JOIN messes m ON mi.mess_id = m.id
      WHERE mi.current_stock <= mi.reorder_threshold
      LIMIT 5
    `).catch(() => ({ rows: [] }));

        for (const item of lowStock.rows) {
            alerts.push({
                type: 'warning',
                message: `Low stock: ${item.ingredient_name} at ${item.mess_name} (${item.current_stock} ${item.unit || 'units'} left)`,
            });
        }

        // Overdue invoices
        const overdue = await pool.query(`
      SELECT COUNT(*)::int as count
      FROM invoices
      WHERE status = 'generated' AND generated_at < NOW() - INTERVAL '5 days'
    `).catch(() => ({ rows: [{ count: 0 }] }));

        if (overdue.rows[0].count > 0) {
            alerts.push({
                type: 'danger',
                message: `${overdue.rows[0].count} subscribers have unpaid invoices`,
            });
        }

        res.json(alerts);
    } catch (err) {
        console.error('Dashboard alerts error:', err);
        res.json([]); // Return empty alerts on error
    }
});

export default router;
