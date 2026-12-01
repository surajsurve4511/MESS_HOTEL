import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../index.js';
import { getTestOrgContext } from './testHelper.js';

describe('Pillar 2: Technical & Load Testing (Overloads)', () => {
    let ctx;
    let messId;
    let dishId;

    beforeAll(async () => {
        ctx = await getTestOrgContext();
        messId = ctx.messes[0]?.id;

        // Fetch a valid dish ID
        const dishRes = await request(app).get('/api/dishes').set('Authorization', `Bearer ${ctx.token}`);
        dishId = dishRes.body.data?.[0]?.id;
    }, 60000); // 60s timeout for hook

    it('Should handle 50 concurrent GET /api/auth/me requests without failing (Rate Limiting check)', async () => {
        const CONCURRENT_REQUESTS = 50;
        const requests = Array.from({ length: CONCURRENT_REQUESTS }).map(() => 
            request(app)
                .get('/api/auth/me')
                .set('Authorization', `Bearer ${ctx.token}`)
        );

        const startTime = Date.now();
        const responses = await Promise.all(requests);
        const duration = Date.now() - startTime;

        console.log(`\n[Load Test] 50 concurrent /api/auth/me requests took ${duration}ms`);

        // Check if any requests failed unexpectedly
        const statusCodes = responses.map(r => r.status);
        const successCount = statusCodes.filter(s => s === 200).length;
        const rateLimitedCount = statusCodes.filter(s => s === 429).length;

        console.log(`Success: ${successCount}, Rate Limited: ${rateLimitedCount}`);

        // We expect either 200, 429, or 401 (if Supabase downstream rate limits token validation).
        statusCodes.forEach(status => {
            expect([200, 429, 401]).toContain(status);
        });
    }, 60000); // 60s timeout for test

    it('Should handle 30 concurrent POST /api/restaurant/orders (Concurrency & DB stress)', async () => {
        // Create a single KOT order 30 times concurrently
        const CONCURRENT_REQUESTS = 30;
        const requests = Array.from({ length: CONCURRENT_REQUESTS }).map((_, i) => 
            request(app)
                .post('/api/restaurant/orders')
                .set('Authorization', `Bearer ${ctx.token}`)
                .send({
                    messId,
                    orderType: 'dine_in',
                    tableNumber: `Load-T${i}`,
                    customerName: `Load Tester ${i}`,
                    items: [
                        { dishId, quantity: 1 }
                    ]
                })
        );

        const startTime = Date.now();
        const responses = await Promise.all(requests);
        const duration = Date.now() - startTime;

        console.log(`\n[Load Test] 30 concurrent /api/restaurant/orders requests took ${duration}ms`);

        const statusCodes = responses.map(r => r.status);
        const successCount = statusCodes.filter(s => s === 201).length;
        
        console.log(`Order Creations Success: ${successCount}`);

        statusCodes.forEach(status => {
            expect([201, 429]).toContain(status);
        });
    }, 60000); // 60s timeout for test
});
