import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from '../index.js';
import { getTestOrgContext } from './testHelper.js';
import supabaseAdmin from '../platform/data/supabase.js';

describe('Business Workflow: End-to-End Restaurant Lifecycle', () => {
    let ctx;
    let messId;
    let dishId;
    let tableId;
    let orderId;
    let kotId;

    beforeAll(async () => {
        ctx = await getTestOrgContext();
        messId = ctx.messes[0]?.id;
        if (!messId) throw new Error('No mess found for test user');
        
        // Find a dish
        const dishRes = await request(app).get('/api/dishes').set('Authorization', `Bearer ${ctx.token}`);
        dishId = dishRes.body.data?.[0]?.id;

        // Fetch tables
        const tableRes = await request(app).get(`/api/restaurant/tables?messId=${messId}`).set('Authorization', `Bearer ${ctx.token}`);
        const tables = tableRes.body.tables || [];
        tableId = tables.find(t => t.status === 'available')?.id || tables[0]?.id;

        if (tableId) {
            // Forcibly clear the table status in case previous tests crashed
            await supabaseAdmin.from('restaurant_tables').update({ status: 'available' }).eq('id', tableId);
        }
    }, 60000);

    let sessionToken;

    it('Step 1: Customer starts QR session', async () => {
        if (!tableId) return;

        const res = await request(app)
            .post('/api/public/restaurant/session/start')
            .send({ tableId });

        expect([200, 201]).toContain(res.status);
        sessionToken = res.body.sessionToken;
        expect(sessionToken).toBeDefined();
    });

    it('Step 2: Customer places a pending QR order', async () => {
        if (!dishId || !sessionToken) return;

        const res = await request(app)
            .post('/api/public/restaurant/order') // Singular /order
            .set('Authorization', `Bearer ${sessionToken}`)
            .send({
                items: [{ dishId, quantity: 2 }],
                customerName: 'Workflow Test',
            });

        expect([200, 201]).toContain(res.status);
        expect(res.body.orderId).toBeDefined();
        orderId = res.body.orderId;
    });

    it('Step 3: Staff confirms the order and triggers KOT', async () => {
        if (!orderId) return;

        const res = await request(app)
            .put(`/api/restaurant/orders/${orderId}/confirm`)
            .set('Authorization', `Bearer ${ctx.token}`);

        expect(res.status).toBe(200);
        expect(res.body.message).toContain('confirmed');
    });

    it('Step 4: Fetch active KOT for kitchen', async () => {
        if (!orderId) return;

        const res = await request(app)
            .get(`/api/restaurant/kot?messId=${messId}`)
            .set('Authorization', `Bearer ${ctx.token}`);

        expect(res.status).toBe(200);
        const kot = res.body.find(k => k.order_id === orderId);
        expect(kot).toBeDefined();
        kotId = kot.id;
    });

    it('Step 5: Kitchen marks KOT as preparing (Triggers Smart ETA & Inventory Deduct)', async () => {
        if (!kotId) return;

        const res = await request(app)
            .put(`/api/restaurant/kot/${kotId}/status`)
            .set('Authorization', `Bearer ${ctx.token}`)
            .send({ status: 'preparing' });

        expect(res.status).toBe(200);
    });

    it('Step 6: Verify parent order status synchronized to preparing and ETA calculated', async () => {
        if (!orderId) return;

        const res = await request(app)
            .get(`/api/restaurant/orders/${orderId}`)
            .set('Authorization', `Bearer ${ctx.token}`);

        expect(res.status).toBe(200);
        expect(res.body.status).toBe('preparing');
        expect(res.body.eta_mins).toBeDefined(); // Smart ETA should be populated
    });

    it('Step 7: Kitchen marks KOT as ready', async () => {
        if (!kotId) return;

        const res = await request(app)
            .put(`/api/restaurant/kot/${kotId}/status`)
            .set('Authorization', `Bearer ${ctx.token}`)
            .send({ status: 'ready' });

        expect(res.status).toBe(200);
    });

    it('Step 8: Waiter marks order as served', async () => {
        if (!orderId) return;

        const res = await request(app)
            .put(`/api/restaurant/orders/${orderId}/status`)
            .set('Authorization', `Bearer ${ctx.token}`)
            .send({ status: 'served' });

        expect(res.status).toBe(200);
    });

    it('Step 9: Generate final bill', async () => {
        if (!orderId) return;

        const res = await request(app)
            .get(`/api/restaurant/orders/${orderId}/bill`)
            .set('Authorization', `Bearer ${ctx.token}`);

        expect(res.status).toBe(200);
        // Returns PDF buffer or JSON
    });

    it('Step 10: Process payment and checkout table', async () => {
        if (!orderId) return;

        const res = await request(app)
            .put(`/api/restaurant/orders/${orderId}/status`)
            .set('Authorization', `Bearer ${ctx.token}`)
            .send({ status: 'paid' });

        expect(res.status).toBe(200);
    });

    it('Step 11: Verify audit logs captured the full lifecycle', async () => {
        if (!orderId) return;

        const res = await request(app)
            .get(`/api/restaurant/orders/${orderId}/audit-log`)
            .set('Authorization', `Bearer ${ctx.token}`);

        expect(res.status).toBe(200);
        expect(res.body.length).toBeGreaterThan(3); // Should have multiple state transitions
    });
});
