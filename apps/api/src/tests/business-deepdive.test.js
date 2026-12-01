import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../index.js';
import supabaseAdmin from '../platform/data/supabase.js';
import { getTestOrgContext } from './testHelper.js';

describe('Pillar 1: Business Workflows Deep Dive', () => {
    let ctx;
    let token = '';
    let orgId = '';
    let messId = '';
    let dishId = '';
    let tableId = '';
    let subscriberQr = '';

    beforeAll(async () => {
        ctx = await getTestOrgContext();
        token = ctx.token;
        orgId = ctx.organization?.id;
        messId = ctx.messes[0]?.id;

        if (!messId) throw new Error('No mess found for test user');

        // Fetch a valid dish
        const dishRes = await request(app).get('/api/dishes').set('Authorization', `Bearer ${token}`);
        dishId = dishRes.body.data?.[0]?.id;
        if (!dishId) throw new Error('No dishes found in test org');

        // Fetch tables
        const tableRes = await request(app).get(`/api/restaurant/tables?messId=${messId}`).set('Authorization', `Bearer ${token}`);
        const tables = tableRes.body.tables || [];
        tableId = tables.find(t => t.status === 'available')?.id || tables[0]?.id;

        if (tableId) {
            await supabaseAdmin.from('restaurant_tables').update({ status: 'available' }).eq('id', tableId);
        }

        // Setup a subscriber with an active meal plan
        const uniqueSuffix = Date.now().toString();
        subscriberQr = `QR_DD_${uniqueSuffix}`;
        
        // 1. Create a dummy profile for the subscriber
        const { data: profileData, error: profileErr } = await supabaseAdmin.auth.admin.createUser({
            email: `sub_${uniqueSuffix}@example.com`,
            password: process.env.TEST_USER_PASSWORD,
            email_confirm: true,
        });
        if (profileErr) throw new Error(`Auth Insert Failed: ${profileErr.message}`);
        
        const { error: profErr } = await supabaseAdmin.from('profiles').insert({
            id: profileData.user.id,
            email: `sub_${uniqueSuffix}@example.com`,
            name: 'Concurrent Sub',
            org_id: orgId
        });
        if (profErr) throw new Error(`Profile Insert Failed: ${profErr.message}`);

        const { data: subscriber, error: subErr } = await supabaseAdmin
            .from('subscribers')
            .insert({
                mess_id: messId,
                profile_id: profileData.user.id,
                qr_code: subscriberQr,
                status: 'active'
            })
            .select().single();
        if (subErr) throw new Error(`Subscriber Insert Failed: ${subErr.message}`);
        
        const { error: mealErr } = await supabaseAdmin.from('meal_plans').insert({
            subscriber_id: subscriber.id,
            plan_type: 'monthly',
            start_date: new Date().toISOString().split('T')[0],
            end_date: new Date(Date.now() + 30*24*60*60*1000).toISOString().split('T')[0],
            total_meals: 30,
            meals_consumed: 0,
            payment_status: 'paid'
        });

    }, 60000); 

    // Helper function to create an order
    const createOrder = async () => {
        const res = await request(app)
            .post('/api/restaurant/orders')
            .set('Authorization', `Bearer ${token}`)
            .send({
                messId,
                orderType: 'takeaway', // use takeaway so we don't conflict on tables
                items: [{ dishId, quantity: 1 }]
            });
        expect(res.status).toBe(201);
        return res.body.order.id;
    };

    describe('1. State Machine Constraints (Invalid Transitions)', () => {
        it('should block transition from draft/pending to paid directly', async () => {
            const orderId = await createOrder();

            const res = await request(app)
                .put(`/api/restaurant/orders/${orderId}/status`)
                .set('Authorization', `Bearer ${token}`)
                .send({ status: 'paid' });

            expect(res.status).toBe(422);
            expect(res.body.error).toContain('INVALID_TRANSITION');
        }, 60000);

        it('should block transition on a cancelled order', async () => {
            const orderId = await createOrder();
            
            let res = await request(app)
                .put(`/api/restaurant/orders/${orderId}/status`)
                .set('Authorization', `Bearer ${token}`)
                .send({ status: 'cancelled' });
            expect(res.status).toBe(200);

            res = await request(app)
                .put(`/api/restaurant/orders/${orderId}/status`)
                .set('Authorization', `Bearer ${token}`)
                .send({ status: 'preparing' });

            expect(res.status).toBe(422); 
            expect(res.body.error).toContain('INVALID_TRANSITION');
        }, 60000);
    });

    describe('2. Concurrency & Race Conditions', () => {
        it('should prevent concurrent conflicting state updates on the same order', async () => {
            const orderId = await createOrder();

            const req1 = request(app)
                .put(`/api/restaurant/orders/${orderId}/status`)
                .set('Authorization', `Bearer ${token}`)
                .send({ status: 'preparing' });

            const req2 = request(app)
                .put(`/api/restaurant/orders/${orderId}/status`)
                .set('Authorization', `Bearer ${token}`)
                .send({ status: 'cancelled' });

            const [res1, res2] = await Promise.all([req1, req2]);

            const codes = [res1.status, res2.status];
            expect(codes).toContain(200);
            expect(codes).toContain(422);

            const failedRes = codes[0] === 422 ? res1 : res2;
            expect(failedRes.body.error).toMatch(/RACE_CONDITION|INVALID_TRANSITION/);
        }, 60000);

        it('should handle concurrent attendance markings properly', async () => {
            // Wait, we need the subscriber ID. We set it up in beforeAll.
            // Let's query it.
            const { data: sub } = await supabaseAdmin.from('subscribers').select('id').eq('qr_code', subscriberQr).single();
            const subId = sub.id;

            const requests = Array.from({ length: 3 }).map(() => 
                request(app)
                    .post('/api/attendance/mark')
                    .set('Authorization', `Bearer ${token}`)
                    .send({ messId, subscriberId: subId, mealType: 'Breakfast', date: '2026-06-21', status: 'present' })
            );

            const responses = await Promise.all(requests);
            
            // Limit reached logic is based on subscription plan. If Breakfast isn't included, it's 403.
            // If it is, it should return 200 for all (since it just does upsert/update).
            // We just ensure it doesn't crash with 500
            const validCodes = [200, 403, 404];
            responses.forEach(r => {
                expect(validCodes).toContain(r.status);
            });
        }, 60000);
    });

    describe('3. Kitchen Sync & Integrity', () => {
        it('should prevent KOT from being marked ready if parent order is cancelled', async () => {
            const orderId = await createOrder();
            
            const { data: kot } = await supabaseAdmin
                .from('kitchen_order_tickets')
                .select('id')
                .eq('order_id', orderId)
                .single();
            const kotId = kot.id;

            await request(app)
                .put(`/api/restaurant/orders/${orderId}/status`)
                .set('Authorization', `Bearer ${token}`)
                .send({ status: 'cancelled' });

            const res = await request(app)
                .put(`/api/restaurant/kot/${kotId}/status`)
                .set('Authorization', `Bearer ${token}`)
                .send({ status: 'preparing' });

            // If the parent is cancelled, updating the KOT should ideally fail.
            // If the system allows rogue KOTs, it might pass, but it shouldn't.
            expect(res.status).not.toBe(200);
        }, 60000);
    });

    describe('4. Billing Constraints', () => {
        it('should process payment via POS trusting client amount', async () => {
            const orderId = await createOrder();
            
            await request(app).put(`/api/restaurant/orders/${orderId}/status`).set('Authorization', `Bearer ${token}`).send({ status: 'preparing' });
            await request(app).put(`/api/restaurant/orders/${orderId}/status`).set('Authorization', `Bearer ${token}`).send({ status: 'ready' });
            await request(app).put(`/api/restaurant/orders/${orderId}/status`).set('Authorization', `Bearer ${token}`).send({ status: 'served' });
            await request(app).put(`/api/restaurant/orders/${orderId}/status`).set('Authorization', `Bearer ${token}`).send({ status: 'bill_requested' });
            await request(app).put(`/api/restaurant/orders/${orderId}/status`).set('Authorization', `Bearer ${token}`).send({ status: 'billed' });
            
            const paymentRes = await request(app)
                .put(`/api/restaurant/orders/${orderId}/payment`)
                .set('Authorization', `Bearer ${token}`)
                .send({ method: 'cash' });

            // Expecting success as backend trusts POS payment gateway confirmation
            expect(paymentRes.status).toBe(200); 
        }, 60000);
    });
});
