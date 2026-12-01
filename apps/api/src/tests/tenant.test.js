import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from '../index.js';
import { getTestOrgContext } from './testHelper.js';

describe('Tenant Isolation & Authorization', () => {
    let ctx;

    beforeAll(async () => {
        ctx = await getTestOrgContext();
    });

    it('should reject access to another organizations messes', async () => {
        // Assume a random UUID that does not belong to the user's org
        const fakeMessId = '00000000-0000-0000-0000-000000000001';

        const res = await request(app)
            .get(`/api/messes/${fakeMessId}`)
            .set('Authorization', `Bearer ${ctx.token}`);

        // Backend requireMessAccess should return 403 or 404
        expect([403, 404]).toContain(res.status);
    });

    it('should prevent fetching orders for a mess the user does not own', async () => {
        const fakeMessId = '00000000-0000-0000-0000-000000000001';

        const res = await request(app)
            .get(`/api/restaurant/orders?messId=${fakeMessId}`)
            .set('Authorization', `Bearer ${ctx.token}`);

        // requireMessAccess should block this and return 403
        expect(res.status).toBe(403);
        expect(res.body.error).toBeDefined();
    });
});
