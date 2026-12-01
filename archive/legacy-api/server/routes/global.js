import express from 'express';
import pool from '../db.js';

const router = express.Router();

// GET /api/global/stats
// Fetch aggregated global statistics for ALL messes under this organization
router.get('/stats', async (req, res) => {
    try {
        const profileId = req.user.id;

        // Verify profile and get org_id
        const profileResult = await pool.query('SELECT org_id FROM profiles WHERE id = $1', [profileId]);
        if (profileResult.rows.length === 0) return res.status(403).json({ error: 'Profile not found' });
        const orgId = profileResult.rows[0].org_id;

        const monthStart = new Date();
        monthStart.setDate(1);
        monthStart.setHours(0, 0, 0, 0);

        // 1. Get all messes for this org
        const messesResult = await pool.query(`
            SELECT id, name, capacity, is_active FROM messes WHERE org_id = $1
        `, [orgId]);
        
        const messes = messesResult.rows;
        if (messes.length === 0) {
            return res.json({ totalRevenue: 0, totalPOS: 0, totalSub: 0, globalAttendance: 0, branchData: [] });
        }

        const messIds = messes.map(m => m.id);

        // 2. Aggregate global invoice revenue
        const invoiceResult = await pool.query(`
            SELECT COALESCE(SUM(p.amount), 0) AS sub_revenue
            FROM invoices i
            LEFT JOIN payments p ON i.id = p.invoice_id
            WHERE i.org_id = $1 AND p.paid_at >= $2::date
        `, [orgId, monthStart]);

        // 3. Aggregate global POS walk-in revenue
        const posResult = await pool.query(`
            SELECT mess_id, COALESCE(SUM(total_amount), 0) as pos_revenue
            FROM pos_orders
            WHERE mess_id = ANY($1) AND status = 'completed' AND created_at >= $2::date
            GROUP BY mess_id
        `, [messIds, monthStart]);

        const posMap = {};
        let totalPOS = 0;
        posResult.rows.forEach(r => {
            posMap[r.mess_id] = parseFloat(r.pos_revenue);
            totalPOS += parseFloat(r.pos_revenue);
        });

        // 4. Global Subscriptions & Active Subscribers
        const subsResult = await pool.query(`
            SELECT mess_id, COUNT(id) as total_subs, COUNT(id) FILTER (WHERE status = 'active') as active_subs
            FROM subscribers
            WHERE mess_id = ANY($1)
            GROUP BY mess_id
        `, [messIds]);

        const subMap = {};
        let totalActiveSubs = 0;
        subsResult.rows.forEach(r => {
            subMap[r.mess_id] = { total: parseInt(r.total_subs), active: parseInt(r.active_subs) };
            totalActiveSubs += parseInt(r.active_subs);
        });

        // 5. Global Attendance (Today)
        const attendanceResult = await pool.query(`
            SELECT mess_id, COUNT(id) FILTER (WHERE status = 'present') as present_today
            FROM meal_attendance
            WHERE mess_id = ANY($1) AND date = CURRENT_DATE
            GROUP BY mess_id
        `, [messIds]);

        const attendanceMap = {};
        let globalAttendance = 0;
        attendanceResult.rows.forEach(r => {
            attendanceMap[r.mess_id] = parseInt(r.present_today);
            globalAttendance += parseInt(r.present_today);
        });

        // Combine into branchData
        const branchData = messes.map(m => ({
            id: m.id,
            name: m.name,
            isActive: m.is_active,
            capacity: m.capacity,
            activeSubs: subMap[m.id]?.active || 0,
            presentToday: attendanceMap[m.id] || 0,
            posRevenueMonth: posMap[m.id] || 0
        }));

        res.json({
            totalSubRevenue: parseFloat(invoiceResult.rows[0].sub_revenue),
            totalPOSRevenue: totalPOS,
            totalActiveSubs,
            globalAttendanceToday: globalAttendance,
            branchData,
            orgId
        });
    } catch (err) {
        console.error('Fetch global stats error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
