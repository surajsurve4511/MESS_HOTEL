import express from 'express';
import pool from '../db.js';

const router = express.Router();

// POST /api/billing/generate — Generate monthly invoices from attendance
router.post('/generate', async (req, res) => {
    try {
        const { messId, month } = req.body; // month = 'YYYY-MM-01'
        const userId = req.user.id;

        if (!messId || !month) return res.status(400).json({ error: 'messId and month required' });

        // Get all active subscribers
        const subs = await pool.query(`
            SELECT s.id, s.plan_id,
                   sp.price_monthly, sp.price_per_meal, sp.absence_credit, sp.meals_included
            FROM subscribers s
            LEFT JOIN subscription_plans sp ON s.plan_id = sp.id
            WHERE s.mess_id = $1 AND s.status = 'active'
        `, [messId]);

        const monthStart = month;
        const nextMonth = new Date(month);
        nextMonth.setMonth(nextMonth.getMonth() + 1);
        const monthEnd = nextMonth.toISOString().split('T')[0];

        let generated = 0;

        for (const sub of subs.rows) {
            // Check if invoice already exists
            const existing = await pool.query(
                'SELECT id FROM invoices WHERE subscriber_id = $1 AND month = $2',
                [sub.id, monthStart]
            );
            if (existing.rows.length > 0) continue;

            // Count attendance
            const attendance = await pool.query(`
                SELECT status, COUNT(*) as count
                FROM subscriber_attendance
                WHERE subscriber_id = $1 AND date >= $2 AND date < $3
                GROUP BY status
            `, [sub.id, monthStart, monthEnd]);

            const counts = {};
            for (const row of attendance.rows) {
                counts[row.status] = parseInt(row.count);
            }

            const presentCount = counts['present'] || 0;
            const absentCount = counts['absent'] || 0;
            const totalSlots = presentCount + absentCount;

            // Calculate amount
            let amountDue = 0;
            let credits = 0;

            if (sub.price_monthly > 0) {
                // Flat monthly plan
                amountDue = parseFloat(sub.price_monthly);
                if (sub.absence_credit && sub.price_per_meal > 0) {
                    credits = absentCount * parseFloat(sub.price_per_meal);
                    amountDue = Math.max(0, amountDue - credits);
                }
            } else if (sub.price_per_meal > 0) {
                // Per-meal plan
                amountDue = presentCount * parseFloat(sub.price_per_meal);
            }

            await pool.query(`
                INSERT INTO invoices (subscriber_id, mess_id, month, total_slots, present_count, absent_count, credits, amount_due, status)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'generated')
            `, [sub.id, messId, monthStart, totalSlots, presentCount, absentCount, credits, amountDue]);

            generated++;
        }

        res.json({ message: `Generated ${generated} invoices for ${month}` });
    } catch (err) {
        console.error('Generate invoices error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// GET /api/billing/invoices?messId&month
router.get('/invoices', async (req, res) => {
    try {
        const { messId, month } = req.query;
        if (!messId) return res.status(400).json({ error: 'messId required' });

        let query = `
            SELECT i.*, p.name AS subscriber_name, p.phone AS subscriber_phone,
                   sp.name AS plan_name
            FROM invoices i
            JOIN subscribers s ON i.subscriber_id = s.id
            JOIN profiles p ON s.profile_id = p.id
            LEFT JOIN subscription_plans sp ON s.plan_id = sp.id
            WHERE i.mess_id = $1
        `;
        const params = [messId];

        if (month) {
            query += ' AND i.month = $2';
            params.push(month);
        }

        query += ' ORDER BY p.name ASC';

        const result = await pool.query(query, params);
        res.json(result.rows);
    } catch (err) {
        console.error('Fetch invoices error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST /api/billing/pay — Record a payment
router.post('/pay', async (req, res) => {
    try {
        const { invoiceId, amount, method, reference } = req.body;
        const userId = req.user.id;

        if (!invoiceId || !amount) return res.status(400).json({ error: 'invoiceId and amount required' });

        await pool.query('BEGIN');

        await pool.query(`
            INSERT INTO payments (invoice_id, amount, method, reference, recorded_by, paid_at)
            VALUES ($1, $2, $3, $4, $5, NOW())
        `, [invoiceId, amount, method || 'cash', reference || null, userId]);

        // Check total paid vs amount_due
        const invoice = await pool.query('SELECT amount_due FROM invoices WHERE id = $1', [invoiceId]);
        const totalPaid = await pool.query('SELECT COALESCE(SUM(amount), 0) as total FROM payments WHERE invoice_id = $1', [invoiceId]);

        const paid = parseFloat(totalPaid.rows[0].total);
        const due = parseFloat(invoice.rows[0].amount_due);

        if (paid >= due) {
            await pool.query("UPDATE invoices SET status = 'paid' WHERE id = $1", [invoiceId]);
        }

        await pool.query('COMMIT');
        res.json({ message: 'Payment recorded', totalPaid: paid, amountDue: due, status: paid >= due ? 'paid' : 'partial' });
    } catch (err) {
        await pool.query('ROLLBACK');
        console.error('Record payment error:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
