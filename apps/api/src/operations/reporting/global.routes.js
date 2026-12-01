/** Aggregate reports restricted to current authorized locations. Codex, 2026-10-08. */
import express from 'express';
import supabaseAdmin from '../../platform/data/supabase.js';
import { getScopedMessIds } from '../../lib/authz.js';
import { logger } from '../../platform/observability/logger.js';

const router = express.Router();

// GET /api/global/stats — Aggregate only locations allowed by the current role.
router.get('/stats', async (req, res) => {
    try {
        const orgId = req.user.org_id;

        const monthStart = new Date();
        monthStart.setDate(1);
        monthStart.setHours(0, 0, 0, 0);
        const monthStartStr = monthStart.toISOString();
        const todayStr = new Date().toISOString().split('T')[0];

        const scopedIds = await getScopedMessIds(req, res);
        if (!scopedIds) return;
        if (!scopedIds.length) return res.json({ totalSubRevenue: 0, totalPOSRevenue: 0, totalActiveSubs: 0, globalAttendanceToday: 0, branchData: [] });

        // 1. Get only locations permitted by the current persisted role.
        const { data: messes, error: messError } = await supabaseAdmin
            .from('messes')
            .select('id, name, capacity, is_active')
            .eq('org_id', orgId).in('id', scopedIds);

        if (messError) throw messError;
        if (!messes || messes.length === 0) {
            return res.json({ totalSubRevenue: 0, totalPOSRevenue: 0, totalActiveSubs: 0, globalAttendanceToday: 0, branchData: [] });
        }

        const messIds = messes.map(m => m.id);

        // 2. POS revenue by mess
        const { data: posOrders, error: posError } = await supabaseAdmin
            .from('pos_orders')
            .select('mess_id, total_amount')
            .in('mess_id', messIds)
            .eq('status', 'completed')
            .gte('created_at', monthStartStr);

        if (posError) throw posError;

        const posMap = {};
        let totalPOS = 0;
        for (const r of (posOrders || [])) {
            const amount = parseFloat(r.total_amount || 0);
            posMap[r.mess_id] = (posMap[r.mess_id] || 0) + amount;
            totalPOS += amount;
        }

        // 3. Subscribers by mess
        const { data: subs, error: subError } = await supabaseAdmin
            .from('subscribers')
            .select('mess_id, status')
            .in('mess_id', messIds);

        if (subError) throw subError;

        const subMap = {};
        let totalActiveSubs = 0;
        for (const s of (subs || [])) {
            if (!subMap[s.mess_id]) subMap[s.mess_id] = { total: 0, active: 0 };
            subMap[s.mess_id].total++;
            if (s.status === 'active') { subMap[s.mess_id].active++; totalActiveSubs++; }
        }

        // 4. Today's attendance by mess
        const { data: attendance, error: attendanceError } = await supabaseAdmin
            .from('subscriber_attendance')
            .select('mess_id, status')
            .in('mess_id', messIds)
            .eq('date', todayStr);

        if (attendanceError) throw attendanceError;

        const attendanceMap = {};
        let globalAttendance = 0;
        for (const a of (attendance || [])) {
            if (a.status === 'present') {
                attendanceMap[a.mess_id] = (attendanceMap[a.mess_id] || 0) + 1;
                globalAttendance++;
            }
        }

        // 5. Subscription revenue
        const { data: payments, error: paymentError } = await supabaseAdmin
            .from('payments')
            .select('amount, invoices!inner(mess_id)')
            .in('invoices.mess_id', messIds)
            .gte('paid_at', monthStartStr);

        if (paymentError) throw paymentError;

        let totalSubRevenue = 0;
        for (const p of (payments || [])) {
            if (p.invoices && messIds.includes(p.invoices.mess_id)) {
                totalSubRevenue += parseFloat(p.amount || 0);
            }
        }

        // Combine into branchData
        const branchData = messes.map(m => ({
            id: m.id,
            name: m.name,
            isActive: m.is_active,
            capacity: m.capacity,
            activeSubs: subMap[m.id]?.active || 0,
            presentToday: attendanceMap[m.id] || 0,
            posRevenueMonth: posMap[m.id] || 0,
        }));

        res.json({
            totalSubRevenue,
            totalPOSRevenue: totalPOS,
            totalActiveSubs,
            globalAttendanceToday: globalAttendance,
            branchData,
            orgId,
        });
    } catch (err) {
        logger.error({ event: 'SCOPED_REPORT_UNAVAILABLE' }, 'Aggregate report unavailable');
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
