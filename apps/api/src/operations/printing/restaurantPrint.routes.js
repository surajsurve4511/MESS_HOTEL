/** Authenticated thermal-job downloads; cloud API never connects to arbitrary printer hosts. */
import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../platform/security/validate.js';
import { requireOrderAccess } from '../../lib/authz.js';
import { fetchBillData } from '../../lib/billGenerator.js';
import supabaseAdmin from '../../platform/data/supabase.js';
import { thermalJob } from './escpos.js';
const router = Router();
const input = { params: z.object({ id: z.uuid(), kind: z.enum(['receipt','kot']) }) };

/** Download immutable bytes; the operator must use a verified local printer and reconcile unknown outcomes. */
router.get('/orders/:id/print/:kind', validate(input), async (req, res) => {
    try {
        const order = await requireOrderAccess(req, res, req.params.id); if (!order) return;
        let job;
        if (req.params.kind === 'receipt') {
            job = await fetchBillData(req.params.id, order.mess_id);
            if (job.error) return res.status(job.status || 503).json({ error: job.error });
        } else {
            const { data, error } = await supabaseAdmin.from('restaurant_orders')
                .select('id,status,order_number,order_type,mess:messes(name),items:restaurant_order_items(quantity,variant_name,cooking_notes,dish:dishes(name))')
                .eq('id', req.params.id).eq('mess_id', order.mess_id).maybeSingle();
            if (error || !data) return res.status(503).json({ error: 'Kitchen ticket unavailable' });
            if (!['confirmed','preparing','partially_ready','ready','served','bill_requested','billed','paid','completed'].includes(data.status))
                return res.status(409).json({ error: 'Kitchen printing requires an accepted order' });
            job = { order: data, items: data.items, orgName: data.mess?.name };
        }
        const bytes = thermalJob(job, req.params.kind);
        res.set('Cache-Control', 'no-store').set('Content-Type', 'application/octet-stream')
            .set('Content-Disposition', `attachment; filename="${req.params.kind}-${req.params.id}.escpos"`).send(bytes);
    } catch (error) {
        res.status(error?.message === 'THERMAL_TEXT_UNSUPPORTED' ? 422 : 503).json({ error: error?.message === 'THERMAL_TEXT_UNSUPPORTED'
            ? 'This raw printer profile supports printable ASCII only. Use a verified Unicode-capable OS driver/PDF workflow for this document.' : 'Thermal job unavailable' });
    }
});
export default router;
