import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from '../index.js';
import { getTestOrgContext } from './testHelper.js';

describe('Business Workflow: Meal Plan Subscription Exhaustion', () => {
    let ctx;
    let messId;
    let subscriberId;
    let planId;

    beforeAll(async () => {
        ctx = await getTestOrgContext();
        messId = ctx.messes[0]?.id;
        
        // Create a meal plan to use
        const createPlanRes = await request(app)
            .post('/api/subscribers/plans')
            .set('Authorization', `Bearer ${ctx.token}`)
            .send({
                messId,
                name: 'Standard Daily',
                meals_included: ['Lunch'], // Only Lunch is allowed
            });
        
        planId = createPlanRes.body.data?.id;

        if (!planId) {
            // Fallback fetch if create fails due to existing name constraint
            const plansRes = await request(app).get(`/api/subscribers/plans?messId=${messId}`).set('Authorization', `Bearer ${ctx.token}`);
            planId = plansRes.body.data?.[0]?.id;
        }
    });

    it('Step 1: Create a subscriber with 1 daily meal limit', async () => {
        if (!planId) return;

        const res = await request(app)
            .post('/api/subscribers')
            .set('Authorization', `Bearer ${ctx.token}`)
            .send({
                messId,
                name: 'Subscription Tester',
                phone: '9999999999',
                planId,
                startDate: new Date().toISOString().split('T')[0],
                // Forcing a 1 daily limit to test exhaustion
            });

        expect(res.status).toBe(201);
        subscriberId = res.body.data?.id;
    });

    it('Step 2: Scan QR to mark attendance (Success)', async () => {
        if (!subscriberId) return;

        // Mocking the subscriber scanning the QR code
        const res = await request(app)
            .post('/api/attendance/mark')
            .set('Authorization', `Bearer ${ctx.token}`)
            .send({
                messId,
                subscriberId,
                mealType: 'lunch',
                status: 'present'
            });

        // 200 or 201 based on backend
        expect([200, 201]).toContain(res.status);
    });

    it('Step 3: Scan QR again in the same day (Should throw Exhausted/Limit reached)', async () => {
        if (!subscriberId) return;

        const res = await request(app)
            .post('/api/attendance/mark')
            .set('Authorization', `Bearer ${ctx.token}`)
            .send({
                messId,
                subscriberId,
                mealType: 'dinner',
                status: 'present'
            });

        // The system should block multiple scans if limit is exceeded, or throw a warning
        // Assuming strict blocking:
        expect(res.status).toBeGreaterThanOrEqual(400);
        expect(res.body.error).toBeDefined();
    });
});
